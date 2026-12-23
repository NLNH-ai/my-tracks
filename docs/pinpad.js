'use strict';

const PinPad = (() => {
  const size = 6;
  const letters = ['', '', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'];
  const keys = [1,2,3,4,5,6,7,8,9,0].map(n =>
    `<button type="button" class="pin-key" data-digit="${n}" aria-label="${n}">
      <span>${n}</span><small aria-hidden="true">${letters[n]}</small>
    </button>`
  ).join('');

  function mount(container, onComplete) {
    const pad = document.createElement('div');
    pad.className = 'pinpad';
    pad.setAttribute('role','group');
    pad.setAttribute('aria-label','6자리 비밀번호 입력');
    pad.innerHTML = `<div class="pin-dots" aria-hidden="true">${'<i></i>'.repeat(size)}</div>
      <span class="pin-count" role="status" aria-atomic="true"></span>
      <div class="pin-keys">${keys}
        <button type="button" class="pin-key pin-erase" data-digit="Backspace" aria-label="한 자리 지우기">
          <svg class="ico" width="25" height="25" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m2 12 6-8h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8Z M11 9l6 6m0-6-6 6"/>
          </svg>
        </button>
      </div>`;
    container.replaceChildren(pad);
    const dots = pad.querySelector('.pin-dots');
    const count = pad.querySelector('.pin-count');
    const buttons = pad.querySelectorAll('button');
    const events = new AbortController();
    let value = '';
    let busy = false;

    function draw() {
      Array.from(dots.children).forEach((dot,i) => dot.classList.toggle('filled',i < value.length));
      count.textContent = `${size}자리 중 ${value.length}자리 입력`;
      for (const button of buttons) button.disabled = busy;
    }

    function enter(key) {
      if (busy || !pad.isConnected || pad.closest('[inert],[hidden]')) return;
      dots.classList.remove('mismatch');
      value = key === 'Backspace' ? value.slice(0,-1) : value + key;
      busy = value.length === size;
      draw();
      if (busy) {
        const code = value;
        value = '';
        onComplete(code);
      }
    }

    pad.addEventListener('click', event => {
      const button = event.target.closest('button[data-digit]');
      if (button) enter(button.dataset.digit);
    }, { signal:events.signal });
    document.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      if (event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
      if (event.key !== 'Backspace' && !/^[0-9]$/.test(event.key)) return;
      if (!pad.isConnected || !pad.getClientRects().length || pad.closest('[inert]')) return;
      event.preventDefault();
      if (!event.repeat) enter(event.key);
    }, { signal:events.signal });

    function reset(error = false) {
      value = '';
      busy = false;
      dots.classList.toggle('mismatch',error);
      draw();
    }
    function destroy() {
      events.abort();
      value = '';
      pad.remove();
    }
    draw();
    return { destroy, reset };
  }
  return { mount };
})();
