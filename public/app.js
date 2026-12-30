'use strict';

// ---- MBTI 셀렉트 ----
const MBTI = ['INTJ','INTP','ENTJ','ENTP','INFJ','INFP','ENFJ','ENFP','ISTJ','ISFJ','ESTJ','ESFJ','ISTP','ISFP','ESTP','ESFP'];
const mbtiOptions = '<option value="">선택 안 함</option>' + MBTI.map((m) => `<option value="${m}">${m}</option>`).join('');
['mbti-select', 'mbti-a', 'mbti-b'].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.innerHTML = mbtiOptions;
});

// ---- 시/분 셀렉트 ----
const hourOptions = '<option value="">시</option>' + Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}시</option>`).join('');
const minOptions = '<option value="">분</option>' + Array.from({ length: 12 }, (_, i) => `<option value="${i * 5}">${String(i * 5).padStart(2, '0')}분</option>`).join('');
document.querySelectorAll('.hour-sel').forEach((el) => (el.innerHTML = hourOptions));
document.querySelectorAll('.min-sel').forEach((el) => (el.innerHTML = minOptions));

// ---- 결제(포트원 PortOne V2) ----
let PAY = { payEnabled: false, codeEnabled: false, portOneStoreId: '', portOneChannelKey: '', price: 4900, orderName: '프리미엄 패스', passHours: 24 };
fetch('/api/config').then((r) => r.json()).then((c) => { PAY = c; renderPassBanner(); }).catch(() => {});

function newOrderId(prefix) {
  return prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
}

// ---- 통합 이용권(패스): 1회 결제 → 유효기간(기본 24시간) 동안 모든 탭 무제한 ----
const PASS_LS = 'saju_pass';
function getPass() {
  try {
    const p = JSON.parse(localStorage.getItem(PASS_LS) || 'null');
    if (p && p.token && p.expiresAt && p.expiresAt > Date.now()) return p;
  } catch {}
  return null;
}
function passToken() { const p = getPass(); return p ? p.token : undefined; }
function savePass(token, expiresAt) {
  if (!token) return;
  const exp = expiresAt || (Date.now() + (PAY.passHours || 24) * 3600 * 1000);
  try { localStorage.setItem(PASS_LS, JSON.stringify({ token, expiresAt: exp })); } catch {}
  renderPassBanner();
}
function renderPassBanner() {
  const el = document.getElementById('pass-banner');
  if (!el) return;
  const p = getPass();
  if (!p) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  const d = new Date(p.expiresAt);
  const pad = (n) => String(n).padStart(2, '0');
  const until = `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  el.innerHTML = `⭐ 프리미엄 이용권 이용 중 — <b>${until}</b>까지 모든 메뉴 무제한`;
  el.classList.remove('hidden');
}

// 포트원 결제 요청 → PC는 팝업(프로미스 반환), 모바일은 /pay/success.html 로 리다이렉트되어 이어짐
async function openPortOnePayment(kind, payload, customer) {
  if (!window.PortOne) { alert('결제 모듈을 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.'); return; }
  const orderId = newOrderId(kind);
  sessionStorage.setItem('pendingOrder', JSON.stringify({ kind, orderId, payload, price: PAY.price }));
  let rsp;
  try {
    rsp = await PortOne.requestPayment({
      storeId: PAY.portOneStoreId,
      channelKey: PAY.portOneChannelKey,
      paymentId: orderId,
      orderName: PAY.orderName,
      totalAmount: PAY.price,
      currency: 'CURRENCY_KRW',
      payMethod: 'CARD',
      customer: customer ? { fullName: customer.fullName, email: customer.email } : undefined,
      redirectUrl: location.origin + '/pay/success.html',
    });
  } catch (e) {
    alert('결제를 시작하지 못했어요: ' + ((e && e.message) || e));
    return;
  }
  // 모바일 리다이렉트면 여기 도달 전 페이지가 이동함. PC 팝업이면 rsp 로 결과가 돌아옴.
  if (!rsp) return;
  if (rsp.code != null) {
    if (!/취소|cancel/i.test((rsp.message || '') + (rsp.code || ''))) {
      alert('결제 실패: ' + (rsp.message || rsp.code));
    }
    return;
  }
  // 결제창에서 승인됨 → 서버에서 포트원 조회로 검증
  try {
    const res = await fetch('/api/payment/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentId: rsp.paymentId || orderId }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok || !data.unlockToken) {
      alert('결제 승인 확인에 실패했어요: ' + (data.message || res.status));
      return;
    }
    sessionStorage.removeItem('pendingOrder');
    savePass(data.unlockToken, data.expiresAt);
    runPremiumByKind(kind, payload, data.unlockToken);
  } catch (e) {
    alert('결제 확인 중 오류가 났어요: ' + ((e && e.message) || e));
  }
}

// 결제 완료(또는 결제 비활성)된 프리미엄을 종류별로 생성
function runPremiumByKind(kind, payload, unlockToken) {
  payload = payload || {};
  if (kind === 'saju') { activateTab('saju'); runPremiumSaju({ ...payload, unlockToken }); }
  else if (kind === 'taro') { activateTab('taro'); runTaro(payload.focus || 'total', { premium: true, unlockToken, concern: payload.concern }); }
  else if (kind === 'daily') { activateTab('daily'); runDaily({ premium: true, unlockToken }); }
  else if (kind === 'gunghap') { activateTab('gunghap'); runGunghap(payload, { premium: true, unlockToken }); }
}

// 프리미엄 진입: 유효한 패스가 있으면 바로 생성. 없으면 결제(PG) 또는 이용 코드로 해제.
// generate(unlockToken) 는 실제 생성 함수. 반환 false = 사용자가 취소함.
async function enterPremium(kind, payload, generate) {
  if (!getPass()) {
    if (PAY.payEnabled) {
      const buyer = await getBuyer();
      if (!buyer) return false; // 취소
      await openPortOnePayment(kind, payload, buyer); // 성공 시 runPremiumByKind가 생성
      return true;
    }
    if (PAY.codeEnabled) {
      const pass = await redeemCodeFlow();
      if (!pass) return false; // 취소/실패
      savePass(pass.token, pass.expiresAt);
      generate(pass.token);
      return true;
    }
  }
  generate(passToken()); // 패스 보유 or 결제·코드 비활성(로컬) → 바로 생성
  return true;
}

// 이용 코드(쿠폰) 입력 모달 → 서버 검증 → 통합 이용권 반환 (취소/실패 시 null)
function redeemCodeFlow() {
  return new Promise((resolve) => {
    const overlay = document.getElementById('code-modal');
    const input = document.getElementById('cm-code');
    const errEl = document.getElementById('cm-err');
    if (!overlay || !input) { resolve(null); return; }
    input.value = '';
    if (errEl) errEl.textContent = '';
    overlay.classList.remove('hidden');
    setTimeout(() => input.focus(), 50);
    const okBtn = document.getElementById('cm-ok');
    const cancelBtn = document.getElementById('cm-cancel');
    const cleanup = () => { overlay.classList.add('hidden'); okBtn.onclick = null; cancelBtn.onclick = null; input.onkeydown = null; };
    const submit = async () => {
      const code = (input.value || '').trim();
      if (!code) { if (errEl) errEl.textContent = '코드를 입력해 주세요.'; return; }
      okBtn.disabled = true;
      if (errEl) errEl.textContent = '확인 중…';
      try {
        const res = await fetch('/api/unlock/code', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok || !data.unlockToken) {
          if (errEl) errEl.textContent = data.message || '유효하지 않은 코드예요.';
          okBtn.disabled = false; return;
        }
        cleanup(); resolve({ token: data.unlockToken, expiresAt: data.expiresAt });
      } catch (e) {
        if (errEl) errEl.textContent = '확인 중 오류가 났어요. 잠시 후 다시 시도해 주세요.';
        okBtn.disabled = false;
      }
    };
    okBtn.disabled = false;
    okBtn.onclick = submit;
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
    cancelBtn.onclick = () => { cleanup(); resolve(null); };
  });
}

// 프리미엄 구매자 정보 모달 (이니시스 결제: 영수증·안내용 이메일). 한 번 입력하면 세션 동안 재사용.
function getBuyer() {
  return new Promise((resolve) => {
    const overlay = document.getElementById('buyer-modal');
    const nameEl = document.getElementById('bm-name');
    const emailEl = document.getElementById('bm-email');
    if (!overlay || !emailEl) { resolve(null); return; }
    let cached = null;
    try { cached = JSON.parse(sessionStorage.getItem('buyerInfo') || 'null'); } catch {}
    if (cached) {
      emailEl.value = cached.email || '';
      if (nameEl) nameEl.value = cached.fullName && cached.fullName !== '사주랩 고객' ? cached.fullName : '';
    }
    overlay.classList.remove('hidden');
    const okBtn = document.getElementById('bm-ok');
    const cancelBtn = document.getElementById('bm-cancel');
    const cleanup = () => { overlay.classList.add('hidden'); okBtn.onclick = null; cancelBtn.onclick = null; };
    okBtn.onclick = () => {
      const email = (emailEl.value || '').trim();
      if (!email || !email.includes('@')) { alert('영수증·안내를 받을 이메일을 입력해 주세요.'); return; }
      const buyer = { fullName: ((nameEl && nameEl.value) || '').trim() || '사주랩 고객', email };
      try { sessionStorage.setItem('buyerInfo', JSON.stringify(buyer)); } catch {}
      cleanup(); resolve(buyer);
    };
    cancelBtn.onclick = () => { cleanup(); resolve(null); };
  });
}

function activateTab(name) {
  const btn = document.querySelector('.tab[data-tab="' + name + '"]');
  if (btn) btn.click();
}

// 프리미엄 사주 생성 (결제 완료 후 또는 결제 비활성 시 직접)
async function runPremiumSaju(body) {
  const box = document.getElementById('saju-result');
  box.classList.remove('hidden');
  box.innerHTML = loadingHTML('당신만의 리포트를 작성하는 중… 🔮');
  try {
    const reading = await streamRun('/api/saju', body, {
      onMeta: (m) => { box.innerHTML = renderSaju({ ...m, reading: '' }); markWriting(box); },
      onDelta: (acc) => { const el = box.querySelector('.reading'); if (el) el.innerHTML = mdToHtml(acc); },
    });
    wireActions(box, reading, '사주리포트.png');
  } catch (err) {
    box.innerHTML = `<div class="err">⚠️ ${escapeHtml(err.message)}</div>`;
  }
}

// ---- 탭 ----
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    if (btn.dataset.tab === 'daily') showDaily();
  });
});

// ---- 오행 색상 ----
const OH_COLORS = { 목: '#3fb37f', 화: '#e4572e', 토: '#d4a02a', 금: '#c9ced6', 수: '#3a6ea5' };
function elName(k) {
  return { 목: '나무', 화: '불', 토: '흙', 금: '쇠', 수: '물' }[k] || '';
}

// ---- 미니 마크다운 ----
function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function inline(s) {
  return escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
}
function mdToHtml(md) {
  const lines = (md || '').split('\n');
  let html = '';
  let inList = false;
  const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { closeList(); continue; }
    let m;
    if ((m = line.match(/^###\s+(.*)/))) { closeList(); html += `<h3>${inline(m[1])}</h3>`; }
    else if ((m = line.match(/^##\s+(.*)/))) { closeList(); html += `<h2>${inline(m[1])}</h2>`; }
    else if ((m = line.match(/^#\s+(.*)/))) { closeList(); html += `<h2>${inline(m[1])}</h2>`; }
    else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { closeList(); html += '<hr class="rdiv" />'; }
    else if ((m = line.match(/^\s*[-*•]\s+(.*)/))) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${inline(m[1])}</li>`;
    } else { closeList(); html += `<p>${inline(line)}</p>`; }
  }
  closeList();
  return html;
}

// ---- 공통 ----
function loadingHTML(msg) {
  return `<div class="card loading"><div class="spinner"></div>${msg}<br><small>잠시만요, 곧 글이 흐르기 시작해요…</small></div>`;
}
/**
 * SSE 스트리밍 요청. onMeta(최초 메타), onDelta(텍스트 조각) 콜백.
 * 완료되면 전체 reading 문자열로 resolve.
 */
async function streamRun(url, body, { onMeta, onDelta } = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = '요청 실패';
    try { const j = await res.json(); if (j && (j.message || j.error)) msg = j.message || j.error; } catch {}
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let acc = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      let ev = 'message';
      let dataStr = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) ev = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).replace(/^ /, '');
      }
      if (!dataStr) continue;
      let data;
      try { data = JSON.parse(dataStr); } catch { data = dataStr; }
      if (ev === 'meta') { onMeta && onMeta(data); }
      else if (ev === 'delta') { acc += data; onDelta && onDelta(acc, data); }
      else if (ev === 'error') { throw new Error((data && data.error) || '생성 오류'); }
    }
  }
  return acc;
}
function markWriting(container) {
  const r = container.querySelector('.reading');
  if (r) r.innerHTML = '<div class="writing"><span></span><span></span><span></span> 풀이를 쓰는 중…</div>';
}
async function postJSON(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ ok: false, error: '응답을 읽지 못했어요' }));
  if (!res.ok || !data.ok) throw new Error(data.error || '요청 실패');
  return data;
}

// ---- 결과 액션 (이미지 저장 / 복사) ----
function actionBar() {
  return `<div class="actions">
    <button class="act" data-act="img">📸 이미지로 저장</button>
    <button class="act" data-act="copy">📋 텍스트 복사</button>
  </div>`;
}
function wireActions(container, readingText, filename) {
  const imgBtn = container.querySelector('[data-act=img]');
  const copyBtn = container.querySelector('[data-act=copy]');
  if (imgBtn) imgBtn.onclick = () => saveImage(container, filename, imgBtn);
  if (copyBtn) copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(readingText);
      copyBtn.textContent = '✅ 복사됨';
    } catch {
      copyBtn.textContent = '복사 실패';
    }
    setTimeout(() => (copyBtn.textContent = '📋 텍스트 복사'), 1500);
  };
}
async function saveImage(container, filename, btn) {
  if (typeof html2canvas === 'undefined') { alert('이미지 저장 모듈을 불러오지 못했어요.'); return; }
  const actions = container.querySelector('.actions');
  const banner = document.createElement('div');
  banner.className = 'share-banner';
  banner.innerHTML = `<div class="sb-title">🔮 사주 × MBTI</div><div class="sb-sub">한자 없이 · 점이 아니라 전략</div>`;
  const wm = document.createElement('div');
  wm.className = 'share-wm';
  wm.textContent = '사주 × MBTI · 2027';
  if (btn) btn.textContent = '저장 중…';
  if (actions) actions.style.visibility = 'hidden';
  container.prepend(banner);
  container.appendChild(wm);
  try {
    const canvas = await html2canvas(container, { backgroundColor: '#14102a', scale: 2 });
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = filename;
    a.click();
  } catch (e) {
    alert('이미지 저장에 실패했어요: ' + e.message);
  } finally {
    banner.remove();
    wm.remove();
    if (actions) actions.style.visibility = '';
    if (btn) btn.textContent = '📸 이미지로 저장';
  }
}

// =================== 사주 ===================
function pillarCell(label, p, isDay) {
  if (!p) {
    return `<div class="pillar empty"><div class="plabel">${label}</div><div class="hanja">—</div><div class="branch">미입력</div></div>`;
  }
  const stemKo = p.korean[0], branchKo = p.korean[1];
  const stemHj = p.hanja[0], branchHj = p.hanja[1];
  const sc = OH_COLORS[p.stemEl] || 'var(--gold)';
  const bc = OH_COLORS[p.branchEl] || 'var(--gold)';
  return `<div class="pillar ${isDay ? 'day' : ''}">
    <div class="plabel">${label}${isDay ? ' · 나' : ''}</div>
    <div class="hanja" style="color:${sc}">${stemHj}</div>
    <div class="stem">${stemKo}<i class="eldot" style="background:${sc}"></i></div>
    <div class="hanja" style="color:${bc}">${branchHj}</div>
    <div class="branch">${branchKo}<i class="eldot" style="background:${bc}"></i></div>
  </div>`;
}

function renderSaju(data) {
  const s = data.saju;
  const p = s.pillars;
  const maxOh = Math.max(1, ...Object.values(s.elements));
  const ohRows = Object.entries(s.elements).map(([k, v]) => `
    <div class="oh-row">
      <span>${k} (${elName(k)})</span>
      <div class="oh-track"><div class="oh-fill" style="width:${(v / maxOh) * 100}%;background:${OH_COLORS[k]}"></div></div>
      <span>${v}</span>
    </div>`).join('');

  const badges = [];
  badges.push(`<span class="badge">일간 <b>${s.dayMaster.stem}${s.dayMaster.element ? ' · ' + s.dayMaster.element : ''}</b></span>`);
  if (s.voidBranches && s.voidBranches.length) badges.push(`<span class="badge">공망 <b>${s.voidBranches.join(', ')}</b></span>`);
  if (s.luckPillars) badges.push(`<span class="badge">대운 <b>${s.luckPillars.startAge}세~ (${s.luckPillars.forward ? '순행' : '역행'})</b></span>`);
  if (data.mbti) badges.push(`<span class="badge">MBTI <b>${data.mbti}</b></span>`);
  const modeLabel = data.mode === 'newyear2027' ? '2027 신년운세' : '종합 리포트';

  return `
    <div class="card">
      <div class="saju-head">
        <h2>🧧 내 사주 원국 (나의 설계도)</h2>
        <span class="tag">${modeLabel}${s.input.isLunar ? ' · 음력' : ' · 양력'}</span>
      </div>
      <div class="wonguk">
        ${pillarCell('연주', p.year, false)}
        ${pillarCell('월주', p.month, false)}
        ${pillarCell('일주', p.day, true)}
        ${pillarCell('시주', p.hour, false)}
      </div>
      <div class="ohaeng">
        <div class="oh-title">오행 분포 (글자 색 = 오행 · 막대가 길수록 그 기운이 강해요)</div>
        <div class="oh-bars">${ohRows}</div>
      </div>
      <div class="meta">${badges.join('')}</div>
    </div>
    <div class="reading">${mdToHtml(data.reading)}</div>
    ${actionBar()}
  `;
}

const sajuForm = document.getElementById('saju-form');
const sajuResult = document.getElementById('saju-result');

// 무료/프리미엄 전환: 프리미엄일 때만 리포트 유형(종합/신년운) 노출 + 버튼 문구 변경
const tierSel = sajuForm.querySelector('[name=tier]');
const premiumRow = document.getElementById('premium-row');
const sajuBtn = sajuForm.querySelector('.go');
function syncTier() {
  const premium = tierSel && tierSel.value === 'premium';
  if (premiumRow) premiumRow.style.display = premium ? '' : 'none';
  if (sajuBtn) sajuBtn.textContent = premium ? '⭐ 프리미엄 상세 리포트 받기' : '🆓 무료 요약 받기';
}
if (tierSel) { tierSel.addEventListener('change', syncTier); syncTier(); }

// 무료 베타: 프리미엄 미가용 환경(라이브)에서는 모든 탭의 프리미엄 옵션을 숨기고 무료로 고정
fetch('/api/health').then((r) => r.json()).then((h) => {
  if (h && h.premium === false) {
    document.querySelectorAll('select[name=tier]').forEach((sel) => {
      const opt = sel.querySelector('option[value="premium"]');
      if (opt) opt.remove();
      sel.value = 'free';
    });
    syncTier();
    document.querySelectorAll('.premium-soon').forEach((n) => (n.style.display = ''));
  }
}).catch(() => {});

// 타로·궁합: 프리미엄 선택 시에만 "요즘 고민" 입력칸 노출
function wireTierPremiumFields() {
  [['taro-form', 'taro-premium-field'], ['gunghap-form', 'gunghap-premium-field']].forEach(([formId, fieldId]) => {
    const form = document.getElementById(formId);
    const field = document.getElementById(fieldId);
    if (!form || !field) return;
    const sel = form.querySelector('[name=tier]');
    if (!sel) return;
    const sync = () => { field.style.display = sel.value === 'premium' ? '' : 'none'; };
    sel.addEventListener('change', sync);
    sync();
  });
}
wireTierPremiumFields();

sajuForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(sajuForm).entries());
  // 오전/오후 + 12시간 → 24시간 변환
  let hour, minute;
  if (fd.ampm && fd.hour12) {
    let h = parseInt(fd.hour12, 10) % 12;
    if (fd.ampm === 'pm') h += 12;
    hour = h;
    minute = fd.minute || 0;
  }
  const body = {
    name: fd.name || undefined,
    year: fd.year, month: fd.month, day: fd.day,
    hour, minute,
    isLunar: fd.isLunar === 'true',
    gender: fd.gender || undefined,
    mbti: fd.mbti || undefined,
    mode: fd.mode || 'general',
    concern: fd.concern || undefined,
  };
  const tier = fd.tier || 'free';
  const btn = sajuForm.querySelector('.go');
  btn.disabled = true;
  sajuResult.classList.remove('hidden');
  try {
    if (tier === 'free') {
      sajuResult.innerHTML = loadingHTML('원국을 세우는 중… 🔮');
      const data = await postJSON('/api/saju-free', body);
      sajuResult.innerHTML = renderSaju(data);
      wireActions(sajuResult, data.reading, '사주요약.png');
    } else if (!getPass() && PAY.payEnabled) {
      // 결제 활성 + 패스 없음: 구매자 정보 확인 후 포트원 결제창 열기 (영수증·안내용 이메일)
      const email = (fd.buyerEmail || '').trim();
      if (!email || !email.includes('@')) { sajuResult.classList.add('hidden'); btn.disabled = false; alert('영수증·안내를 받을 이메일을 입력해 주세요.'); return; }
      const customer = {
        fullName: (fd.name || '').trim() || '사주랩 고객',
        email,
      };
      sajuResult.classList.add('hidden');
      await openPortOnePayment('saju', body, customer);
      btn.disabled = false;
      return; // PC는 즉시 이어서 생성 / 모바일은 success.html → 복귀하여 생성됨
    } else if (!getPass() && PAY.codeEnabled) {
      // 코드 모드 + 패스 없음: 이용 코드 입력 → 통합 이용권 발급 후 생성
      sajuResult.classList.add('hidden');
      const pass = await redeemCodeFlow();
      if (!pass) { btn.disabled = false; return; }
      savePass(pass.token, pass.expiresAt);
      sajuResult.classList.remove('hidden');
      await runPremiumSaju({ ...body, unlockToken: pass.token });
    } else {
      // 유효한 패스 보유 or 결제·코드 비활성(로컬): 바로 생성
      await runPremiumSaju({ ...body, unlockToken: passToken() });
    }
  } catch (err) {
    sajuResult.innerHTML = `<div class="err">⚠️ ${escapeHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
});

// =================== 타로 (부채꼴 선택) ===================
const FAN_COUNT = 21;
const POS_DEFAULT = ['과거', '현재', '미래'];
const POS_NEWYEAR = ['상반기', '하반기', '한 해 전략'];
let posNames = POS_DEFAULT;
const taroForm = document.getElementById('taro-form');
const fanArea = document.getElementById('fan-area');
const fanEl = document.getElementById('fan');
const pickCountEl = document.getElementById('pick-count');
const taroResult = document.getElementById('taro-result');
let selected = [];

function buildFan() {
  selected = [];
  const focus = taroForm.querySelector('[name=focus]').value || 'total';
  posNames = focus === 'newyear' ? POS_NEWYEAR : POS_DEFAULT;
  pickCountEl.textContent = '0 / 3';
  fanEl.innerHTML = '';
  const narrow = window.innerWidth < 520;        // 좁은 화면은 두 줄 부채꼴로
  const rows = narrow ? 2 : 1;
  fanEl.classList.toggle('two-row', rows === 2);
  const perRow = Math.ceil(FAN_COUNT / rows);
  const step = 6;
  for (let i = 0; i < FAN_COUNT; i++) {
    const row = Math.floor(i / perRow);
    const idxInRow = i - row * perRow;
    const countInRow = Math.min(perRow, FAN_COUNT - row * perRow);
    const ang = (idxInRow - (countInRow - 1) / 2) * step;
    const el = document.createElement('div');
    el.className = 'fcard' + (row === 1 ? ' row1' : '');
    el.style.transform = `rotate(${ang}deg)`;
    el.dataset.ang = ang;
    el.innerHTML = '<span>✦</span>';
    el.addEventListener('click', () => toggleCard(el));
    fanEl.appendChild(el);
  }
  fanArea.classList.remove('hidden');
  taroResult.classList.add('hidden');
  taroResult.innerHTML = '';
}

function relabelPicks() {
  selected.forEach((el, i) => {
    const ang = Number(el.dataset.ang);
    el.style.transform = `rotate(${ang}deg) translateY(-30px)`;
    let tag = el.querySelector('.fpos');
    if (!tag) { tag = document.createElement('div'); tag.className = 'fpos'; el.appendChild(tag); }
    tag.textContent = posNames[i];
    tag.style.transform = `translateX(-50%) rotate(${-ang}deg)`; // 카드가 기울어도 라벨은 수평
  });
  pickCountEl.textContent = `${selected.length} / 3`;
}

function toggleCard(el) {
  if (el.classList.contains('sel')) {           // 고른 카드를 다시 누르면 선택 취소
    el.classList.remove('sel');
    el.style.transform = `rotate(${el.dataset.ang}deg)`;
    const tag = el.querySelector('.fpos'); if (tag) tag.remove();
    selected = selected.filter((c) => c !== el);
    relabelPicks();
    return;
  }
  if (selected.length >= 3) return;
  el.classList.add('sel');
  selected.push(el);
  relabelPicks();
  if (selected.length === 3) submitTaro();
}

function cardIcon(ko) {
  if (ko.includes('컵')) return '🍷';
  if (ko.includes('완드')) return '🔥';
  if (ko.includes('소드')) return '⚔️';
  if (ko.includes('펜타클')) return '🪙';
  return '🌟';
}
// 라이더-웨이트 퍼블릭 도메인 덱 (public/cards/*.jpg) — 영어명 기준 매핑
const MAJOR_EN = ['The Fool', 'The Magician', 'The High Priestess', 'The Empress', 'The Emperor', 'The Hierophant', 'The Lovers', 'The Chariot', 'Strength', 'The Hermit', 'Wheel of Fortune', 'Justice', 'The Hanged Man', 'Death', 'Temperance', 'The Devil', 'The Tower', 'The Star', 'The Moon', 'The Sun', 'Judgement', 'The World'];
const SUIT_SLUG = { Wands: 'wands', Cups: 'cups', Swords: 'swords', Pentacles: 'pents' };
const RANK_NUM = { Ace: 1, Two: 2, Three: 3, Four: 4, Five: 5, Six: 6, Seven: 7, Eight: 8, Nine: 9, Ten: 10, Page: 11, Knight: 12, Queen: 13, King: 14 };
function cardImage(c) {
  const mi = MAJOR_EN.indexOf(c.en);
  if (mi >= 0) return `cards/major-${mi}.jpg`;
  const m = /^(\w+) of (\w+)$/.exec(c.en || '');
  if (m) {
    const r = RANK_NUM[m[1]], s = SUIT_SLUG[m[2]];
    if (r && s) return `cards/${s}-${r}.jpg`;
  }
  return null;
}
function tcardFront(c) {
  const ori = c.orientation === '정방향' ? 'up' : 'rev';
  const img = cardImage(c);
  if (img) {
    return `<div class="tface front img"><img class="tcard-img${c.orientation === '역방향' ? ' flip' : ''}" src="${img}" alt="${c.ko}"/><span class="ori-badge ${ori}">${c.orientation}</span></div>`;
  }
  return `<div class="tface front"><div class="ico">${cardIcon(c.ko)}</div><div class="tko">${c.ko}</div><div class="ten">${c.en}</div><div class="ori ${ori}">${c.orientation}</div></div>`;
}
function renderTaro(data) {
  const cards = data.cards.map((c) => `
    <div class="tcard-wrap">
      <div class="tcard-inner">
        <div class="tface back"><span>✦</span></div>
        ${tcardFront(c)}
      </div>
      ${c.position ? `<div class="tpos">${c.position}</div>` : ''}
    </div>`).join('');
  return `
    <div class="card">
      <div class="saju-head"><h2>🃏 ${data.focusLabel} · ${data.cards.map((c) => c.position).join(' · ')}</h2><span class="tag">당신이 고른 3장</span></div>
      <div class="cards">${cards}</div>
    </div>
    <div class="reading">${mdToHtml(data.reading)}</div>
    ${actionBar()}
  `;
}

async function submitTaro() {
  const focus = taroForm.querySelector('[name=focus]').value || 'total';
  const tier = (taroForm.querySelector('[name=tier]') || {}).value || 'free';
  const concern = ((taroForm.querySelector('[name=concern]') || {}).value || '').trim() || undefined;
  if (tier === 'premium') {
    const ok = await enterPremium('taro', { focus, concern }, (tok) => { fanArea.classList.add('hidden'); runTaro(focus, { premium: true, unlockToken: tok, concern }); });
    if (!ok) fanEl.querySelectorAll('.fcard').forEach((c) => (c.style.pointerEvents = ''));
    return; // PC 즉시 이어서 생성 / 모바일은 success.html 복귀
  }
  runTaro(focus, { premium: false });
}

function runTaro(focus, opts) {
  opts = opts || {};
  if (fanEl) fanEl.querySelectorAll('.fcard').forEach((c) => (c.style.pointerEvents = 'none'));
  taroResult.classList.remove('hidden');
  taroResult.innerHTML = loadingHTML(opts.premium ? '카드를 깊이 읽는 중… 🃏' : '카드의 흐름을 읽는 중… 🃏');
  return streamRun('/api/taro', { focus, premium: !!opts.premium, unlockToken: opts.unlockToken, concern: opts.concern }, {
    onMeta: (m) => {
      fanArea.classList.add('hidden');
      taroResult.innerHTML = renderTaro({ ...m, reading: '' });
      taroResult.querySelectorAll('.tcard-inner').forEach((el, i) => {
        setTimeout(() => el.classList.add('flipped'), 200 + i * 320);
      });
      markWriting(taroResult);
    },
    onDelta: (acc) => { const el = taroResult.querySelector('.reading'); if (el) el.innerHTML = mdToHtml(acc); },
  })
    .then((reading) => { wireActions(taroResult, reading, '타로리딩.png'); })
    .catch((err) => { taroResult.innerHTML = `<div class="err">⚠️ ${escapeHtml(err.message)}</div>`; });
}

document.getElementById('spread-btn').addEventListener('click', buildFan);
document.getElementById('redeal').addEventListener('click', buildFan);

// =================== 궁합 ===================
function personBody(fd, px) {
  let hour, minute;
  if (fd[px + 'ampm'] && fd[px + 'hour12']) {
    let h = parseInt(fd[px + 'hour12'], 10) % 12;
    if (fd[px + 'ampm'] === 'pm') h += 12;
    hour = h;
    minute = fd[px + 'minute'] || 0;
  }
  return {
    name: fd[px + 'name'] || undefined,
    year: fd[px + 'year'], month: fd[px + 'month'], day: fd[px + 'day'],
    hour, minute,
    isLunar: fd[px + 'isLunar'] === 'true',
    gender: fd[px + 'gender'] || undefined,
    mbti: fd[px + 'mbti'] || undefined,
  };
}
function miniWonguk(s) {
  const p = s.pillars;
  return `<div class="wonguk mini">
    ${pillarCell('연', p.year, false)}
    ${pillarCell('월', p.month, false)}
    ${pillarCell('일', p.day, true)}
    ${pillarCell('시', p.hour, false)}
  </div>`;
}
function renderGunghap(data) {
  const sm = data.reading.match(/([0-9]{1,3})\s*\/\s*100/);
  const score = sm ? Math.min(100, parseInt(sm[1], 10)) : null;
  const scoreHtml = score != null
    ? `<div class="score"><div class="score-num">${score}<small>/100</small></div><div class="score-track"><div class="score-fill" style="width:${score}%"></div></div></div>`
    : '';
  const aLabel = `🧑 나${data.mbtiA ? ' · ' + data.mbtiA : ''}`;
  const bLabel = `💗 상대${data.mbtiB ? ' · ' + data.mbtiB : ''}`;
  return `
    <div class="card">
      <div class="saju-head"><h2>💘 ${data.relation} 궁합</h2><span class="tag">두 사람의 사주</span></div>
      ${scoreHtml}
      <div class="pair-wonguk">
        <div><div class="pw-label">${aLabel}</div>${miniWonguk(data.a)}</div>
        <div><div class="pw-label">${bLabel}</div>${miniWonguk(data.b)}</div>
      </div>
    </div>
    <div class="reading">${mdToHtml(data.reading)}</div>
    ${actionBar()}
  `;
}

// =================== 오늘의 카드 (하루 1장 고정) ===================
const DAILY_LS = 'saju_daily_card';
const dailyIntro = document.getElementById('daily-intro');
const dailyBtn = document.getElementById('daily-btn');
const dailyDateEl = document.getElementById('daily-date');
const dailyResult = document.getElementById('daily-result');
const dailyTierSel = document.getElementById('daily-tier');

function todayKey() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function renderDaily(data, dateStr, fromCache) {
  const c = data.cards[0];
  const note = fromCache
    ? `<div class="daily-note">오늘은 이미 확인했어요 — 내일 다시 만나요 🌙</div>`
    : '';
  return `
    <div class="card">
      <div class="saju-head"><h2>🌙 오늘의 카드</h2><span class="tag">${dateStr}</span></div>
      ${note}
      <div class="cards">
        <div class="tcard-wrap">
          <div class="tcard-inner">
            <div class="tface back"><span>✦</span></div>
            ${tcardFront(c)}
          </div>
        </div>
      </div>
    </div>
    <div class="reading">${mdToHtml(data.reading)}</div>
    ${actionBar()}
  `;
}
function showDaily() {
  const today = todayKey();
  if (dailyDateEl) dailyDateEl.textContent = today;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(DAILY_LS) || 'null'); } catch { saved = null; }
  if (saved && saved.date === today && saved.data) {
    dailyIntro.classList.add('hidden');
    dailyResult.classList.remove('hidden');
    dailyResult.innerHTML = renderDaily(saved.data, today, true);
    dailyResult.querySelectorAll('.tcard-inner').forEach((el) => el.classList.add('flipped'));
    wireActions(dailyResult, saved.data.reading, '오늘의카드.png');
  } else {
    dailyIntro.classList.remove('hidden');
    if (dailyBtn) dailyBtn.disabled = false;
    dailyResult.classList.add('hidden');
    dailyResult.innerHTML = '';
  }
}
if (dailyBtn) {
  dailyBtn.addEventListener('click', async () => {
    const tier = (dailyTierSel && dailyTierSel.value) || 'free';
    if (tier === 'premium') {
      await enterPremium('daily', {}, (tok) => runDaily({ premium: true, unlockToken: tok }));
      return; // PC 즉시 / 모바일 success.html 복귀
    }
    runDaily({ premium: false });
  });
}

async function runDaily(opts) {
  opts = opts || {};
  const today = todayKey();
  dailyBtn.disabled = true;
  dailyResult.classList.remove('hidden');
  dailyResult.innerHTML = loadingHTML('오늘의 카드를 뽑는 중… 🌙');
  try {
    let meta = null;
    const reading = await streamRun('/api/daily', { premium: !!opts.premium, unlockToken: opts.unlockToken }, {
      onMeta: (m) => {
        meta = m;
        dailyIntro.classList.add('hidden');
        dailyResult.innerHTML = renderDaily({ cards: m.cards, reading: '' }, today, false);
        dailyResult.querySelectorAll('.tcard-inner').forEach((el) => setTimeout(() => el.classList.add('flipped'), 200));
        markWriting(dailyResult);
      },
      onDelta: (acc) => { const el = dailyResult.querySelector('.reading'); if (el) el.innerHTML = mdToHtml(acc); },
    });
    const data = { cards: meta.cards, reading };
    try { localStorage.setItem(DAILY_LS, JSON.stringify({ date: today, data })); } catch {}
    wireActions(dailyResult, reading, '오늘의카드.png');
  } catch (err) {
    dailyResult.innerHTML = `<div class="err">⚠️ ${escapeHtml(err.message)}</div>`;
    dailyBtn.disabled = false;
  }
}
showDaily();

// =================== 궁합 ===================
const gunghapForm = document.getElementById('gunghap-form');
const gunghapResult = document.getElementById('gunghap-result');
gunghapForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(gunghapForm).entries());
  const body = { relation: fd.relation || '연인', a: personBody(fd, 'a_'), b: personBody(fd, 'b_'), concern: (fd.concern || '').trim() || undefined };
  const tier = fd.tier || 'free';
  if (tier === 'premium') {
    await enterPremium('gunghap', body, (tok) => runGunghap(body, { premium: true, unlockToken: tok }));
    return; // PC 즉시 / 모바일 success.html 복귀
  }
  runGunghap(body, { premium: false });
});

async function runGunghap(body, opts) {
  opts = opts || {};
  const btn = gunghapForm.querySelector('.go');
  btn.disabled = true;
  gunghapResult.classList.remove('hidden');
  gunghapResult.innerHTML = loadingHTML('두 사람의 사주를 맞춰보는 중… 💘');
  try {
    let meta = null;
    const reading = await streamRun('/api/gunghap', { ...body, premium: !!opts.premium, unlockToken: opts.unlockToken }, {
      onMeta: (m) => { meta = m; gunghapResult.innerHTML = renderGunghap({ ...m, reading: '' }); markWriting(gunghapResult); },
      onDelta: (acc) => { const el = gunghapResult.querySelector('.reading'); if (el) el.innerHTML = mdToHtml(acc); },
    });
    gunghapResult.innerHTML = renderGunghap({ ...meta, reading });
    wireActions(gunghapResult, reading, '궁합리포트.png');
  } catch (err) {
    gunghapResult.innerHTML = `<div class="err">⚠️ ${escapeHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
}

// ---- 결제 완료 후 복귀: 프리미엄 생성 이어가기 ----
(function resumeAfterPayment() {
  const token = sessionStorage.getItem('unlockToken');
  const raw = sessionStorage.getItem('pendingOrder');
  if (!token || !raw) return;
  const exp = parseInt(sessionStorage.getItem('unlockExpiresAt') || '', 10);
  sessionStorage.removeItem('unlockToken');
  sessionStorage.removeItem('unlockExpiresAt');
  sessionStorage.removeItem('pendingOrder');
  savePass(token, Number.isFinite(exp) ? exp : undefined);
  let pending;
  try { pending = JSON.parse(raw); } catch { return; }
  if (pending && pending.kind) {
    runPremiumByKind(pending.kind, pending.payload, token);
  }
})();
