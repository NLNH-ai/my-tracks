'use strict';

const Vault = (() => {
  const enc = new TextEncoder();
  const salt = enc.encode('my-tracks-kj/v2');
  const params = label => ({ name:'HKDF', hash:'SHA-256', salt, info:enc.encode(label) });
  let key = null;
  let access = null;
  let material = null;

  function base64(bytes) {
    let encoded = '';
    for (let n = 0; n < bytes.length; n += 8192) {
      encoded += String.fromCharCode(...bytes.subarray(n, n + 8192));
    }
    return btoa(encoded);
  }

  const decode = text => Uint8Array.from(atob(text),ch => ch.charCodeAt(0));

  async function activate(raw) {
    if (raw.length !== 64) throw Error('code');
    const boardKey = await crypto.subtle.importKey('raw',raw.subarray(0,32),'AES-GCM',false,['encrypt','decrypt']);
    clear();
    material = raw;
    key = boardKey;
    access = base64(raw.subarray(32));
  }

  async function open(input) {
    clear();
    const code = input.replace(/[\s-]+/g, '').toUpperCase();
    if (!/^[0-9A-HJKMNP-TV-Z]{24}$/.test(code)) throw Error('code');
    const secret = await crypto.subtle.importKey('raw',enc.encode(code),'HKDF',false,['deriveBits']);
    const raw = new Uint8Array(64);
    raw.set(new Uint8Array(await crypto.subtle.deriveBits(params('board'),secret,256)));
    raw.set(new Uint8Array(await crypto.subtle.deriveBits(params('access'),secret,256)),32);
    await activate(raw);
  }

  async function pinKeys(pin, pinSalt) {
    if (!/^[0-9]{6}$/.test(pin) || pinSalt.length !== 16) throw Error('pin');
    const start = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bytes = new Uint8Array(await crypto.subtle.deriveBits({
      name:'PBKDF2', hash:'SHA-256', salt:pinSalt, iterations:600000
    }, start, 512));
    const wrapping = await crypto.subtle.importKey('raw',bytes.subarray(0,32),'AES-GCM',false,['encrypt','decrypt']);
    const proof = base64(bytes.subarray(32));
    bytes.fill(0);
    return { wrapping,proof };
  }

  // Rewrap only the existing board and access keys. A PIN change never
  // rewrites board records or stores the recovery code.
  async function protect(pin) {
    if (!material) throw Error('code');
    const pinSalt = crypto.getRandomValues(new Uint8Array(16));
    const { wrapping,proof } = await pinKeys(pin,pinSalt);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wrapped = await crypto.subtle.encrypt({ name:'AES-GCM',iv },wrapping,material);
    return { salt:base64(pinSalt), proof, wrapped:base64(Uint8Array.from([...iv,...new Uint8Array(wrapped)])) };
  }

  async function openPin(pin, pinSalt, verify) {
    clear();
    const { wrapping,proof } = await pinKeys(pin,decode(pinSalt));
    const response = await verify({ salt:pinSalt,proof });
    const bytes = decode(response.wrapped);
    const raw = await crypto.subtle.decrypt({ name:'AES-GCM',iv:bytes.subarray(0,12) },wrapping,bytes.subarray(12));
    await activate(new Uint8Array(raw));
  }

  function clear() {
    if (material) material.fill(0);
    material = null;
    key = null;
    access = null;
  }

  async function pack(doc) {
    if (!key) throw Error('code');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM',iv },key,enc.encode(JSON.stringify(doc)));
    const payload = new Uint8Array(12 + encrypted.byteLength);
    payload.set(iv);
    payload.set(new Uint8Array(encrypted),12);
    return base64(payload);
  }

  async function unpack(content) {
    if (!key) throw Error('code');
    const bytes = decode(content);
    const data = await crypto.subtle.decrypt({ name:'AES-GCM',iv:bytes.subarray(0,12) },key,bytes.subarray(12));
    return JSON.parse(new TextDecoder().decode(data));
  }
  return { open, clear, pack, unpack, protect, openPin, access: () => access };
})();
