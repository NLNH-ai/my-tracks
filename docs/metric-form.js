'use strict';

const MetricForm = (() => {
  const kinds = Tracks.metricKinds;
  const isMoney = kind => kind === 'income' || kind === 'benefit';
  const esc = text => String(text).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);

  function render(p, now) {
    const metrics = Object.entries(p.metrics || {});
    return `<div class="dialog-head"><h2 id="dialogTitle">성과 기록</h2>
      <button class="tool" type="button" data-act="close" aria-label="닫기">✕</button></div>
      <form id="metric-form" data-id="${esc(p.id)}">
        <div class="fields">
          <strong>${esc(p.title)}</strong>
          <label>지표<select name="metricKey" ${metrics.length ? 'autofocus' : ''}>
            ${metrics.map(([key,m])=>`<option value="${esc(key)}">${esc(m.label)} (${esc(m.unit)})</option>`).join('')}
            <option value="">새 지표 추가</option></select></label>
          <small class="metric-last"></small>
          <fieldset class="metric-spec">
            <div class="two">
              <label>지표 이름<input name="metricLabel" maxlength="32" placeholder="예) 응모" required ${metrics.length ? '' : 'autofocus'}></label>
              <label>기록 방식<select name="metricKind">
                ${Object.entries(kinds).map(([key,text])=>`<option value="${key}">${text}</option>`).join('')}
              </select></label>
            </div>
            <div class="two">
              <label>단위<input name="metricUnit" maxlength="10" value="건" required></label>
              <label>출처<input name="metricSource" maxlength="100" value="직접 입력" required></label>
            </div>
          </fieldset>
          <div class="two">
            <label>기준일<input type="date" name="metricDate" min="1900-01-01" max="${esc(now)}" value="${esc(now)}" required></label>
            <label><span class="metric-caption">누적 합계</span>
              <input name="metricValue" type="text" inputmode="numeric" maxlength="21" required aria-describedby="metric-hint">
            </label>
          </div>
          <small id="metric-hint" aria-live="polite"></small>
        </div>
        <div class="actions"><button type="button" data-act="close" class="outline">취소</button>
          <button type="submit" class="primary">저장</button></div>
      </form>`;
  }

  function setup(form, p, now) {
    const f = form.elements;
    const spec = form.querySelector('.metric-spec');
    const last = form.querySelector('.metric-last');
    const hint = form.querySelector('#metric-hint');
    let unit = f.metricUnit.value;
    function refresh(reset) {
      const m = p.metrics?.[f.metricKey.value];
      spec.hidden = spec.disabled = !!m;
      last.hidden = !m;
      if (m) {
        const latest = Object.keys(m.points).sort().at(-1);
        last.textContent = `${latest} 기준 ${m.points[latest].toLocaleString('ko-KR')}${m.unit} · ${m.source}`;
      }
      const kind = m?.kind || f.metricKind.value;
      f.metricUnit.readOnly = isMoney(kind);
      f.metricUnit.value = isMoney(kind) ? '원' : unit;
      const saved = m?.points[f.metricDate.value];
      if (reset) f.metricValue.value = saved ?? '';
      const label = kind === 'level' ? '현재 수치' : '누적 합계';
      form.querySelector('.metric-caption').textContent = label + ' (' + (m?.unit || f.metricUnit.value) + ')';
      const info = kind === 'level' ? '기준일에 확인한 수치를 입력하세요.' :
        isMoney(kind) ? '기준일까지 실제 받은 금액의 누적 합계를 입력하세요.' : '기준일까지의 전체 누적 수량을 입력하세요.';
      hint.textContent = info + (saved === undefined ? '' : ' 이 날짜의 기존 값을 수정합니다.');
    }
    f.metricDate.max = now;
    f.metricKey.onchange = () => refresh(true);
    f.metricDate.onchange = () => refresh(!!f.metricKey.value);
    f.metricKind.onchange = () => refresh(false);
    f.metricUnit.oninput = () => { unit = f.metricUnit.value; refresh(false); };
    refresh(true);
  }

  function read(form, p) {
    const f = form.elements;
    const value = f.metricValue.value.trim();
    const date = f.metricDate.value;
    if (!date || date > f.metricDate.max) {
      throw Error('오늘까지의 올바른 기준일을 선택해 주세요.');
    }
    const total = Number(value.replaceAll(',',''));
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) || !Number.isSafeInteger(total)) {
      throw Error('0 이상의 정수를 입력해 주세요.');
    }
    const key = f.metricKey.value;
    let spec;
    if (key) {
      if (!Object.hasOwn(p.metrics || {}, key)) throw Error('지표를 다시 선택해 주세요.');
      const {label,kind,unit,source} = p.metrics[key];
      spec = {label,kind,unit,source};
    } else {
      const label = f.metricLabel.value.trim();
      const kind = f.metricKind.value;
      const unit = isMoney(kind) ? '원' : f.metricUnit.value.trim();
      const source = f.metricSource.value.trim();
      if (!label || label.length > 32 || !unit || unit.length > 10 || !source || source.length > 100 || !Object.hasOwn(kinds,kind)) {
        throw Error('지표 이름과 기록 방식, 단위, 출처를 확인해 주세요.');
      }
      if (Object.values(p.metrics || {}).some(m=>m.label.trim().toLowerCase() === label.toLowerCase())) {
        throw Error('같은 이름의 지표가 있습니다. 기존 지표를 선택해 주세요.');
      }
      spec = {label,kind,unit,source};
    }
    return Tracks.recordMetric(p,key || crypto.randomUUID(),spec,date,total);
  }
  return {render, setup, read};
})();
