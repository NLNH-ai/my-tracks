'use strict';

const Revenue = (() => {
  const goal=10000000;
  const levels=['','낮음','중간','높음'];
  const paths=Tracks.businessPaths;
  const won=n=>n.toLocaleString('ko-KR')+'원';
  const compact=n=>n>=10000&&n%10000===0?(n/10000).toLocaleString('ko-KR')+'만 원':won(n);
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const direct=b=>['product','service','media'].includes(b.path);

  // New projects get an immediate estimate, even before their first review.
  function infer(p) {
    const label=p.title+' '+p.focus;
    const make=(path,risk,upside,reason,next)=>({path,risk,upside,reason,next});
    if (/입사|인턴|구직|채용|여행|독서|수강|사내 업무/.test(p.title)||['학업','자기계발','생활','취미'].includes(p.category))
      return make('other',1,1,'학습·생활·근로소득은 개인 사업 매출에서 제외','직접 판매할 상품이 생기면 별도 프로젝트로 분리');
    if (Tracks.area(p)==='research'||/설문|리서치 패널|경품|응모|좌담회|이벤트 당첨/.test(p.title))
      return make('other',1,1,'참여 보상과 경품은 매출에서 제외','참여와 수령은 수익과 성과에서 확인');
    if (/공모전|창업 지원|서포터즈|출품|포트폴리오|공모 사업|지원사업/.test(p.title))
      return make('support',2,1,'노출과 고객 소개는 가능하지만 판매 연결은 불확실','문의나 견적으로 연결된 사례 확인');
    if (Tracks.area(p)==='platform'||/외주|프리랜서|납품|용역|대행|제작 의뢰|유료 작업/.test(label))
      return make('service',2,2,'일감과 단가에 따라 수입이 달라지고 작업 시간이 듦','유료 계약과 투입 시간 대비 이익 확인');
    if (/구독|유료 앱|SaaS|디지털 상품|온라인 판매|유료 서비스/i.test(label)||['웹 개발','AI 서비스'].includes(p.category))
      return make('product',3,3,'반복 판매할 수 있지만 고객 확보와 유지 비용이 불확실','기능 추가 전에 외부 고객의 첫 결제 검증');
    if (/유튜브|쇼츠|릴스|채널 운영|광고 수익/.test(p.title)||['영상 제작','콘텐츠'].includes(p.category))
      return make('media',3,2,'노출 편차가 크고 꾸준한 제작이 필요','공개한 작품에서 유료 문의가 발생했는지 확인');
    return make('other',1,1,'직접 판매 근거가 아직 부족함','누가 무엇에 비용을 지불하는지 확인');
  }
  const plan=p=>p.manualBusiness||p.business||infer(p);
  function summary(items,month) {
    const entries=items.map(p=>p.sales?.[month]).filter(Boolean);
    const amount=entries.reduce((n,s)=>n+s.amount,0);
    const cost=entries.length&&entries.every(s=>s.cost!==undefined)?entries.reduce((n,s)=>n+s.cost,0):null;
    return {count:entries.length,amount,cost,remaining:Math.max(0,goal-amount),percent:amount*100/goal};
  }
  function shift(month,delta) {
    const [y,m]=month.split('-').map(Number);
    return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);
  }
  function save(p,month,v) {
    const out={...p},prior=p.sales?.[month];
    const b={path:v.path,risk:+v.risk,upside:+v.upside,reason:v.reason.trim(),next:v.next.trim()};
    if(v.price||v.units){b.price=+v.price;b.units=+v.units;}
    if(!Tracks.validBusiness(b))throw Error('분류와 다음 행동을 확인하고, 목표 단가와 수량은 함께 입력하세요.');
    const current=plan(p);
    if(v.reset)delete out.manualBusiness;
    else if(Object.keys({...current,...b}).some(k=>k!=='reviewed'&&b[k]!==current[k]))out.manualBusiness=b;
    if(!v.amount && (v.cost||v.source.trim()))throw Error('매출액을 입력하세요. 매출이 없으면 0을 입력하세요.');
    if(v.amount){
      const sale={amount:+v.amount,source:v.source.trim(),manual:true};
      if(v.cost) sale.cost=+v.cost;
      if(!Tracks.validSales({[month]:sale}))throw Error('월 매출과 비용은 원 단위로 입력하고 집계 근거를 적어 주세요.');
      if(!prior||['amount','source','cost'].some(k=>sale[k]!==prior[k]))out.sales={...p.sales,[month]:sale};
    } else if(prior) {
      if(!v.clear)throw Error('기록을 지우려면 해당 월 매출 삭제를 선택하세요.');
      out.sales={...p.sales};
      delete out.sales[month];
    }
    return out;
  }

  function form(p,month){
    const b=plan(p),s=p.sales?.[month];
    const options=(map,value)=>Object.entries(map).filter(([,label])=>label).map(([k,l])=>
      `<option value="${k}" ${String(value)===k?'selected':''}>${l}</option>`).join('');
    const input=(key,value,min=0)=>`<input type="number" name="${key}" inputmode="numeric" min="${min}" max="1000000000000" step="1" value="${value??''}" placeholder="미확인">`;
    return `<div class="dialog-head"><h2 id="dialogTitle">수익화 기록</h2><button class="tool" data-act="close" aria-label="닫기">✕</button></div>
      <form id="sales-form" data-id="${p.id}" data-month="${month}"><div class="fields">
      <strong>${escape(p.title)} · ${month}</strong>
      <small>환불을 뺀 월 누계로 교체합니다. 같은 매출은 대표 프로젝트 한 곳에만 기록하세요. 미확인은 비우고 확인된 무매출은 0을 입력하세요.</small>
      <div class="two"><label>월 매출 (원)${input('amount',s?.amount)}</label><label>직접비 (원)${input('cost',s?.cost)}</label></div>
      <label>집계 근거<input name="source" maxlength="100" value="${escape(s?.source)}" placeholder="예) 월별 판매 내역"></label>
      ${s?'<label><span><input type="checkbox" name="clear"> 위 금액과 근거를 비운 후 해당 월 매출 삭제</span></label>':''}
      <label>수익 경로<select name="path">${options(paths,b.path)}</select></label>
      <div class="two"><label>리스크<select name="risk">${options(levels,b.risk)}</select></label><label>수익 잠재력<select name="upside">${options(levels,b.upside)}</select></label></div>
      <label>분류 근거<textarea name="reason" rows="2" maxlength="180" required>${escape(b.reason)}</textarea></label>
      <label>다음 행동<textarea name="next" rows="2" maxlength="180" required>${escape(b.next)}</textarea></label>
      <div class="two"><label>목표 단가 (원)${input('price',b.price,1)}</label><label>월 목표 수량${input('units',b.units,1)}</label></div>
      <small>목표 단가와 수량은 가정입니다. 분류나 목표를 수정하면 자동 분석보다 우선합니다.</small>
      ${p.manualBusiness?'<label><span><input type="checkbox" name="reset"> 자동 분류와 목표로 복귀</span></label>':''}
      </div><div class="actions"><button type="button" data-act="close" class="outline">취소</button><button type="submit" class="primary">저장</button></div></form>`;
  }

  // Keep the global order when changing tracks. A new item waits for the next review.
  const rank=p=>p.salesPriority?.rank??Number.MAX_SAFE_INTEGER;
  const group=p=>p.salesPriority?.group||'pending';
  const byRank=(a,b)=>rank(a)-rank(b)||a.title.localeCompare(b.title,'ko');
  function priorities(list,ui,{esc,button,empty}){
    const sorted=[...list].sort(byRank);
    const labels={all:'전체',...Tracks.salesGroups};
    if (sorted.some(p=>!p.salesPriority)) labels.pending='검토 전';
    const filter=Object.hasOwn(labels,ui.priorityGroup)?ui.priorityGroup:'all';
    const matches=(p,key)=>key==='all'||group(p)===key;
    const reviewed=sorted.filter(p=>p.salesPriority).map(p=>p.business?.reviewed).filter(Boolean).sort().at(-1);
    const tabs=Object.entries(labels).map(([key,name])=>
      `<button data-act="priorityGroup" data-id="${key}" aria-pressed="${key===filter}">${name} <b>${sorted.filter(p=>matches(p,key)).length}</b></button>`
    ).join('');
    const focus=sorted.filter(p=>group(p)==='focus').map(p=>{
      const b=plan(p);
      return `<article><small>${rank(p)}순위 · ${esc(p.title)}</small>
        <h3>${esc(p.salesPriority.label||paths[b.path])}</h3>
        <p>${esc(b.reason)}</p><p class="priority-next"><b>먼저</b> ${esc(b.next)}</p></article>`;
    }).join('');
    const rows=sorted.filter(p=>matches(p,filter)).map(p=>{
      const b=plan(p),key=group(p),label=p.salesPriority?.label;
      return `<details class="priority-row">
        <summary><b class="priority-number">${p.salesPriority?rank(p):'–'}</b>
          <span class="priority-name"><strong>${esc(p.title)}</strong><small>${Tracks.names[p.track]} · ${Tracks.phases[Tracks.phase(p)]}</small></span>
          <span class="priority-state ${key}">${labels[key]}</span>
          <span class="priority-move">${label?`<b>${esc(label)}</b> `:''}${esc(b.next)}</span></summary>
        <div class="rev-detail"><b>판단 근거</b><p>${esc(b.reason)}</p>
          <small>${paths[b.path]} · 리스크 ${levels[b.risk]} · 수익 잠재력 ${levels[b.upside]}${p.manualBusiness?' · 직접 분류':''}</small>
          <div>${button('edit','프로젝트 열기',null,'outline',p.id)}
            ${button('salesEdit','매출·분류 수정',null,'outline',p.id)}</div></div>
      </details>`;
    }).join('');
    return `<div class="rev priorities">
      <section class="rev-goal priority-plan">
        <div class="rev-line"><h2>월매출 1,000만 원 · 지금 집중</h2>
          ${button('page','수익화 로드맵 →',null,'priority-link','revenue')}</div>
        ${focus?`<div class="priority-focus">${focus}</div>`:'<p>이 트랙에서 집중 대상으로 정한 활동은 아직 없습니다.</p>'}
      </section>
      <section class="panel"><div class="rev-line"><h2>활동별 추천 순서 <em id="priority-total" aria-live="polite"></em></h2>
        <input type="search" id="priority-query" aria-label="활동과 판단 근거 검색" placeholder="활동·근거·다음 행동 검색" value="${esc(ui.priorityQuery)}"></div>
        <p class="priority-caption">유료 고객에 가까운 정도, 반복 판매 가능성, 필요한 시간과 비용을 비교했습니다. ${reviewed?'분석 '+reviewed:''}</p>
        <div class="rev-filters priority-tabs">${tabs}</div>
        <p class="priority-caption">전체 트랙 기준 순위입니다. 활동을 누르면 판단 근거가 열립니다. 기존 마감과 진행 상태는 그대로 유지합니다.</p>
        ${rows}<div id="priority-empty" ${rows?'hidden':''}>${empty('조건에 맞는 활동이 없습니다.')}</div></section></div>`;
  }

  function page(all,list,ui,{esc,button,empty},reports={}){
    const month=ui.revenueMonth||ui.now.slice(0,7),filter=ui.revenueFilter||'';
    const m=summary(all,month),prior=summary(all,shift(month,-1));
    const rows=list.map(p=>({p,b:plan(p),sale:p.sales?.[month]}));
    const reviewed=all.map(p=>p.business?.reviewed).filter(Boolean).sort().at(-1);
    const reviews=Object.entries(reports).filter(([date,r])=>date.startsWith(month)&&r.revenue)
      .sort(([a],[b])=>b.localeCompare(a));
    const forecast=all.map(p=>({p,b:plan(p)})).filter(x=>x.b.units&&direct(x.b))
      .sort((x,y)=>y.b.price*y.b.units-x.b.price*x.b.units);
    const sum=forecast.reduce((n,{b})=>n+b.units*b.price,0);
    const arrow=(delta,symbol,label)=>`<button aria-label="${label}" data-act="salesMonth" data-id="${shift(month,delta)}"
      ${delta>0&&month>=ui.now.slice(0,7)||delta<0&&month==='1900-01'?'disabled':''}>${symbol}</button>`;
    const matches=({b,sale},key)=>!key||key==='sales'&&sale||b.path===key||key===b.risk+'-'+b.upside;
    const choice=(key,label,cls='')=>`<button class="${cls}" data-act="salesFilter" data-id="${key}" aria-pressed="${key===filter}">${label}<b>${rows.filter(r=>matches(r,key)).length}</b></button>`;
    const selected=rows.filter(r=>matches(r,filter)).sort((x,y)=>
      rank(x.p)-rank(y.p)||
      (y.sale?.amount??-1)-(x.sale?.amount??-1)||Number(!!y.b.units)-Number(!!x.b.units)||
      Number(direct(y.b))-Number(direct(x.b))||Number(x.p.status==='done')-Number(y.p.status==='done')||
      y.b.upside-x.b.upside||x.b.risk-y.b.risk||x.p.title.localeCompare(y.p.title,'ko'));
    const badge=p=>p.salesPriority?`${rank(p)}순위 · ${Tracks.salesGroups[group(p)]} · `:'';
    const row=({p,b,sale})=>`<details class="rev-item"><summary><span><small>${badge(p)}${paths[b.path]} · ${Tracks.names[p.track]}</small><strong>${esc(p.title)}</strong></span>
      <span class="rev-tags"><i>리스크 ${levels[b.risk]}</i><i>잠재력 ${levels[b.upside]}</i></span><b>${sale?won(sale.amount):'미확인'}</b></summary>
      <div class="rev-detail"><small>${p.manualBusiness?'직접 분류':p.business?.reviewed?'분석 '+p.business.reviewed:'자동 추정'}</small>
      <p>${esc(b.reason)}</p><p><b>다음 행동</b>　${esc(b.next)}</p>
      ${sale?`<p>${esc(sale.source)} · ${sale.cost===undefined?'직접비 미확인':'직접비 '+won(sale.cost)+' · 차감 후 '+won(sale.amount-sale.cost)}</p>`:''}
      ${button('salesEdit','매출·분류 수정',null,'primary',p.id)} ${button('edit','프로젝트 열기',null,'outline',p.id)}</div></details>`;
    return `<div class="rev">
      <section class="rev-goal">
       <div class="rev-line"><span>전체 트랙 · 월매출 목표 <b>1,000만 원</b></span>
       <div>${arrow(-1,'‹','이전 달')} ${month.replace('-','년 ')}월 ${arrow(1,'›','다음 달')}</div></div>
       <div class="rev-amount">${m.count?won(m.amount):'매출 미확인'} <small>${m.count?Number(m.percent.toFixed(2))+'% 달성 · '+m.count+'개 기록':'확인된 판매 기록을 기다리고 있습니다'}</small></div>
       <div class="rev-track"><i style="width:${Math.min(100,m.percent)}%"></i></div>
       <div class="rev-stats"><span>목표까지<b>${m.count?won(m.remaining):'미확인'}</b></span><span>전월 매출<b>${prior.count?compact(prior.amount):'미확인'}</b></span>
       <span>직접비 차감 후<b>${m.cost===null?'비용 미확인':won(m.amount-m.cost)}</b></span></div>
      </section>
      <section class="panel rev-box"><div class="rev-line"><h2>월매출 단계</h2>${button('page','전체 '+all.length+'개 매출 우선순위 →',null,'more','priorities')}</div>
       <small>마지막 분석 ${reviewed||'대기 중'}</small>
       <div class="rev-miles">${[[100000,'첫 유료 고객'],[1000000,'반복 주문 검증'],[5000000,'이익 남는 경로 확대'],[goal,'재구매와 유지율 관리']].map(([n,text],i,a)=>
        `<div class="${m.count&&m.amount>=n?'hit':!i||m.amount>=a[i-1][0]?'next':''}"><b>${compact(n)}</b><small>${text}</small></div>`).join('')}</div>
       <small>환불 차감 후 확인된 매출만 합산합니다. 급여·지원금·상금·설문 보상·예상액은 제외합니다. 직접비에는 수수료와 AI 사용료 등을 포함합니다.</small>
      </section>
      <section class="panel rev-box">
        <div class="rev-line"><h2>목표 구성안</h2><b>${sum?compact(sum):'설정 전'}</b></div>
        <small>기존 단가와 수량을 가정한 전체 트랙의 시나리오입니다. 보류한 가정도 포함하며 실행 순서와 실제 매출은 별도로 관리합니다.</small>
        ${forecast.map(({p,b})=>`<button class="rev-case" data-act="salesEdit" data-id="${p.id}"><span><strong>${esc(p.title)}</strong><small>${badge(p)}리스크 ${levels[b.risk]} · 잠재력 ${levels[b.upside]} · 월매출 ${p.sales?.[month]?compact(p.sales[month].amount):'미확인'}</small><small>${esc(b.next)}</small></span>
        <span>${compact(b.price)} × ${b.units.toLocaleString('ko-KR')}<b>${compact(b.price*b.units)}</b></span></button>`).join('')||'<p>아래 프로젝트에서 목표 단가와 월 수량을 설정하세요.</p>'}
        ${sum&&sum!==goal?`<small>목표 대비 ${compact(Math.abs(goal-sum))} ${goal>sum?'미배분':'초과'}</small>`:''}
      </section>
      <section class="panel rev-box"><div class="rev-line"><h2>주간 수익화 분석</h2><small>매주 일요일 20시 · 한국 시간</small></div>
        ${reviews.map(([date,r],i)=>`<details class="rev-week" ${i?'':'open'}><summary>${date}</summary><p>${esc(r.revenue)}</p></details>`).join('')||'<small>이 달의 주간 분석이 아직 없습니다. 판매 근거와 비용, 이어갈 일과 보류할 일을 점검합니다.</small>'}
      </section>
      <section class="panel rev-box"><div class="rev-line"><h2>리스크와 수익 잠재력</h2><small>${rows.length}개 활동</small></div>
      <small>리스크는 실패 시 시간·비용과 유지 부담, 잠재력은 반복 판매와 규모 확대 가능성입니다. 칸을 눌러 해당 활동을 확인하세요.</small>
      <div class="rev-map"><small>잠재력 ↓</small>${levels.slice(1).map(l=>`<small>위험 ${l}</small>`).join('')}
       ${[3,2,1].map(u=>`<small>${levels[u]}</small>`+[1,2,3].map(r=>choice(r+'-'+u,`<span>위험 ${levels[r]} · 잠재력 ${levels[u]}</span>`,'u'+u)).join('')).join('')}</div>
      <div class="rev-filters">${choice('','전체')+choice('sales','매출 기록')+Object.entries(paths).map(([k,v])=>choice(k,v)).join('')}</div>
      <div class="rev-line"><h2>프로젝트별 분석 · ${selected.length}</h2><input id="sales-query" type="search" placeholder="프로젝트 검색" aria-label="수익화 프로젝트 검색"></div>
      ${selected.map(row).join('')}<div id="sales-empty" ${selected.length?'hidden':''}>${empty('조건에 맞는 프로젝트가 없습니다.')}</div></section></div>`;
  }
  return {infer,plan,summary,save,page,form,priorities};
})();
if(typeof module!=='undefined')module.exports=Revenue;
