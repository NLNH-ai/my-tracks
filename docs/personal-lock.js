'use strict';

const PersonalLock = (() => {
  const signOut = '';
  const art = '<div class="vault-art"><img src="./assets/mark.svg" width="30" height="30" alt="">My Tracks</div>';

  async function request(method, data) {
    const headers = { 'Content-Type':'application/json' };
    if (method === 'PUT') headers['X-Tracks-Access'] = Vault.access();
    const response = await fetch('https://my-tracks-kj.nlnh123.chatgpt.site/api/pin', {
      method, headers, cache:'no-store', credentials:'omit', redirect:'manual',
      signal:AbortSignal.timeout(15000), body:data ? JSON.stringify(data) : undefined
    });
    if (response.type === 'opaqueredirect' || response.status === 401) throw Error('login');
    if (response.status === 204) return;
    if (response.status === 409) throw Error('changed');
    if (response.status === 403 && method === 'PUT') throw Error('code');
    if (response.status === 429 || response.status === 403) {
      const reason = await response.json();
      throw Object.assign(Error('pin'), { wait:reason.wait, left:reason.left });
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw Error('offline');
    return response.json();
  }

  function mount(main, { change, message, onOpen, onLogin }) {
    const $ = selector => main.querySelector(selector);
    let pad, timer, active = true, busy = false;
    let enrolled, waitUntil = 0, board = null, choice = '';

    function clearPad() {
      pad?.destroy();
      pad = null;
      clearInterval(timer);
    }

    function destroy() {
      active = false;
      clearPad();
      choice = '';
      board = null;
    }

    function finish() {
      if (!active || !board) return;
      const result = board;
      const hasPin = !!enrolled;
      destroy();
      onOpen(result,hasPin);
    }

    function setBusy(value) {
      busy = value;
      const section = $('.vault-box');
      if (section) section.inert = busy;
    }

    async function start(reason = '') {
      clearPad();
      Vault.clear();
      choice = '';
      board = null;
      main.innerHTML = '<p class="lock-loading">잠금 설정을 확인하고 있습니다.</p>';
      try {
        const info = await request('GET');
        if (!active) return;
        enrolled = info.salt;
        waitUntil = Date.now() + info.wait * 1000;
        if (enrolled) pinScreen(change ? 'verify' : 'unlock',reason);
        else recovery(reason);
      } catch (err) {
        if (!active) return;
        if (err.message === 'login') return onLogin();
        enrolled = undefined;
        recovery('PIN 설정을 확인하지 못했습니다. 기존 코드로 열거나 다시 시도하세요.');
      }
    }

    function recovery(reason = '') {
      clearPad();
      choice = '';
      const initial = enrolled === null;
      const title = initial ? '6자리 PIN 설정' : '복구 코드 확인';
      const details = initial
        ? '기존 24자리 코드로 한 번만 본인 확인을 해 주세요. PC에서 PIN을 만들면 휴대폰에서도 바로 쓸 수 있습니다.'
        : '기존 24자리 코드로 잠금을 풀고 새 PIN을 설정할 수 있습니다.';
      main.innerHTML = `<section class="vault-box panel">${art}
        <div class="unlock"><h1>${title}</h1><p>${details}</p>
          <form id="unlock-form" autocomplete="off">
            <button type="button" class="primary" id="choose-code">코드 파일 선택</button>
            <input id="code-file" type="file" accept="text/plain,.txt" hidden>
            <div class="or">또는 직접 입력</div>
            <label>복구 코드<input id="pass" type="password" autocomplete="off" spellcheck="false"
              placeholder="기존 24자리 코드" required maxlength="60"></label>
            <button class="outline" type="submit">코드 확인</button>
          </form>
          <p id="lock-error" role="alert"></p>
          ${initial ? '' : `<button id="back" class="text-link">${enrolled ? 'PIN 입력으로 돌아가기' : '다시 시도'}</button>`}
          ${signOut}
        </div></section>`;
      $('#lock-error').textContent = reason;
      if ($('#back')) $('#back').onclick = () => start();
      $('#choose-code').onclick = () => $('#code-file').click();
      $('#code-file').onchange = async event => {
        const file = event.target.files[0];
        if (!file) return;
        event.target.value = '';
        try {
          if (file.size > 100) throw Error();
          await confirmCode(await file.text());
        } catch { if (active) recovery('잠금 코드가 들어 있는 텍스트 파일을 선택하세요.'); }
      };
      $('#unlock-form').onsubmit = event => {
        event.preventDefault();
        const value = $('#pass').value;
        $('#pass').value = '';
        confirmCode(value);
      };
    }

    async function confirmCode(code) {
      if (!active || busy) return;
      setBusy(true);
      $('#lock-error').textContent = '코드를 확인하고 있습니다.';
      try {
        await Vault.open(code);
        if (!active) return;
        board = await boardRequest();
        if (!active) return;
        if (enrolled === undefined) return finish();
        pinScreen('new');
      } catch (err) {
        if (!active) return;
        Vault.clear();
        if (err.message === 'login') return onLogin();
        recovery(err.message === 'code' ? '기존 24자리 코드를 다시 확인하세요.' : '기록을 불러오지 못했습니다. 다시 시도하세요.');
      } finally { if (active) setBusy(false); }
    }

    function cooldown() {
      const left = Math.ceil((waitUntil - Date.now()) / 1000);
      if (left <= 0) {
        clearInterval(timer);
        $('#pin-error').textContent = '';
        $('#pin-pad').inert = false;
        pad.reset();
        return;
      }
      $('#pin-pad').inert = true;
      const time = Math.floor(left / 60) + '분 ' + left % 60 + '초';
      $('#pin-error').textContent = '5회 오류로 잠겼습니다. ' + time + ' 후 다시 시도하세요.';
    }

    function pinScreen(step, reason = '') {
      clearPad();
      const entering = step === 'unlock' || step === 'verify';
      const copy = {
        unlock: ['PIN 입력','6자리 숫자로 현황판을 열어 주세요.'],
        verify: ['현재 PIN 입력','PIN을 변경하려면 현재 PIN을 입력하세요.'],
        new: [enrolled ? '새 PIN 입력' : 'PIN 만들기','PC와 휴대폰에서 사용할 숫자 6자리를 정하세요.'],
        confirm: ['PIN 확인','방금 입력한 6자리를 한 번 더 입력하세요.']
      }[step];
      main.innerHTML = `<section class="vault-box panel pin-screen">
        <div class="pin-brand"><img src="./assets/mark.svg" width="25" height="25" alt="">My Tracks</div>
        <div class="pin-content"><h1 id="pin-title" aria-live="polite">${copy[0]}</h1>
        <p class="pin-help">${copy[1]}</p>
        <p id="pin-error" role="status"></p>
        <div id="pin-pad"></div>
        <div class="pin-options">
          <button id="pin-alt" class="text-link" type="button">${entering ? 'PIN을 잊었나요?' : step === 'confirm' ? '처음부터 다시 입력' : enrolled ? '변경하지 않고 열기' : '나중에 설정'}</button>
          ${entering ? signOut : '<button id="pin-cancel" type="button">취소하고 잠그기</button>'}
        </div></div></section>`;
      $('#pin-error').textContent = reason;
      $('#pin-alt').onclick = () => {
        if (busy) return;
        if (entering) return recovery();
        if (step === 'confirm') { choice = ''; return pinScreen('new'); }
        finish();
      };
      if ($('#pin-cancel')) $('#pin-cancel').onclick = () => { change = false; start(); };
      pad = PinPad.mount($('#pin-pad'),value => submitPin(step,value));
      if (entering && waitUntil > Date.now()) {
        cooldown();
        timer = setInterval(cooldown,1000);
      }
    }

    async function submitPin(step,pin) {
      if (busy || !active) return;
      if (step === 'new') {
        choice = pin;
        return pinScreen('confirm');
      }
      if (step === 'confirm' && choice !== pin) {
        choice = '';
        return pinScreen('new','두 PIN이 다릅니다. 처음부터 다시 입력하세요.');
      }
      choice = '';
      setBusy(true);
      $('#pin-error').textContent = step === 'confirm' ? 'PIN 저장 중…' : '잠금 확인 중…';
      try {
        if (step === 'confirm') {
          const entry = await Vault.protect(pin);
          if (!active) return;
          await request('PUT',{ ...entry, previousSalt:enrolled });
          enrolled = entry.salt;
          return finish();
        }
        await Vault.openPin(pin,enrolled,proof => request('POST',proof));
        if (!active) return;
        board = await boardRequest();
        if (!active) return;
        if (step === 'verify') return pinScreen('new');
        finish();
      } catch (err) {
        if (!active) return;
        if (err.message === 'login') return onLogin();
        if (err.message === 'changed') return start('다른 기기에서 설정이 바뀌었습니다. 다시 확인하세요.');
        if (step === 'confirm') return pinScreen('new','저장하지 못했습니다. 연결을 확인하고 다시 입력하세요.');
        Vault.clear();
        pad.reset(true);
        if (err.wait) {
          waitUntil = Date.now() + err.wait * 1000;
          cooldown();
          timer = setInterval(cooldown,1000);
          return;
        }
        $('#pin-error').textContent = err.left
          ? 'PIN이 맞지 않습니다. ' + err.left + '회 남았습니다.'
          : '잠금을 해제하지 못했습니다. 다시 시도하세요.';
      } finally { if (active) setBusy(false); }
    }

    start(message);
    return { destroy };
  }
  return { mount, pinStatus:()=>request('GET'), verifyPin:proof=>request('POST',proof) };
})();
