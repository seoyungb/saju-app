'use strict';
// AI 없이(=비용 0) 규칙기반 궁합 요약. 오행 상생/상극 + 서로 보완으로 점수 산출.
// computeSaju 결과 a, b 를 받아 "NN/100" 점수를 포함한 마크다운 반환.

const GEN = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' }; // a가 b를 '생'함
const CTRL = { 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' }; // a가 b를 '극'함
const EL_MEAN = { 목: '성장·기획', 화: '열정·표현', 토: '안정·신뢰', 금: '결단·완성', 수: '지혜·소통' };

// 관계 유형별 "통계적으로 흔한" 뜨끔 포인트 (저격)
const SNIPE_REL = {
  gen: '잘 맞는 사이일수록 "말 안 해도 알겠지" 하고 표현을 줄이다가, 어느 순간 한쪽이 "나만 신경 쓰나?" 싶어져요. 편한 게 무심함이 되는 순간을 조심하세요.',
  same: '닮아서 통하는 만큼, 같은 지점에서 같이 삐지고 같이 지쳐요. 둘 다 고집이 세면 먼저 손 내미는 사람이 없어서 냉전이 길어지죠.',
  ctrl: '처음엔 "나랑 다른 점"에 끌렸다가, 시간이 지나면 딱 그 점 때문에 제일 많이 부딪혀요. "왜 안 맞춰줘"가 조용히 쌓이기 쉬운 사이예요.',
  none: '서로 달라서 신기하다가도, 기준이 안 맞아 "이걸 왜 이렇게 받아들이지?" 하는 순간이 반복돼요. 다름을 틀림으로 읽지 않는 게 관건이에요.',
};

function relType(e1, e2) {
  if (!e1 || !e2) return 'none';
  if (e1 === e2) return 'same';
  if (GEN[e1] === e2 || GEN[e2] === e1) return 'gen';
  if (CTRL[e1] === e2 || CTRL[e2] === e1) return 'ctrl';
  return 'none';
}

function buildFreeGunghap(a, b, { relation = '연인', mbtiA, mbtiB, nameA, nameB } = {}) {
  const elA = a.dayMaster && a.dayMaster.element;
  const elB = b.dayMaster && b.dayMaster.element;
  const rt = relType(elA, elB);

  let base = 62;
  let relLine = '';
  if (rt === 'gen') { base += 20; relLine = `두 사람의 일간이 **서로 기운을 북돋아 주는(상생)** 관계예요. ${elA}과 ${elB}가 만나 흐름이 자연스럽게 이어져요.`; }
  else if (rt === 'same') { base += 12; relLine = `두 사람 모두 **${elA}(${EL_MEAN[elA]})** 기운이 중심이라 **결이 비슷**해요. 통하는 건 빠르지만, 닮은 만큼 같은 약점도 공유해요.`; }
  else if (rt === 'ctrl') { base -= 4; relLine = `두 사람의 일간이 **서로 밀고 당기는(상극)** 관계예요. 긴장감이 끌림이 되기도 하지만, 역할 분담이 중요해요.`; }
  else { relLine = '두 사람의 기운을 나란히 놓고 살펴봤어요.'; }

  // 서로 보완: 한쪽이 0인 기운을 다른 쪽이 넉넉히 가지면 가점
  const ea = a.elements || {}, eb = b.elements || {};
  const fills = [];
  for (const k of ['목', '화', '토', '금', '수']) {
    if ((ea[k] || 0) === 0 && (eb[k] || 0) >= 2) fills.push({ who: 'B', el: k });
    if ((eb[k] || 0) === 0 && (ea[k] || 0) >= 2) fills.push({ who: 'A', el: k });
  }
  base += Math.min(16, fills.length * 4);

  const score = Math.max(40, Math.min(98, base));
  const who = (n, fallback) => (n ? `${n}님` : fallback);
  const A = who(nameA, '나'), B = who(nameB, '상대');

  const out = [];
  out.push(`## 💘 ${relation} 궁합 요약`);
  out.push(`### 궁합 점수: **${score}/100**`);
  out.push(relLine);
  out.push('');
  out.push(`**🎯 콕 집어 말하면** — ${SNIPE_REL[rt] || SNIPE_REL.none}`);
  out.push('');
  out.push('### 🔆 두 사람의 기운');
  out.push(`- ${A}: 일간 **${(a.dayMaster && a.dayMaster.stem) || '?'}(${elA || '?'})** · ${EL_MEAN[elA] || ''}`);
  out.push(`- ${B}: 일간 **${(b.dayMaster && b.dayMaster.stem) || '?'}(${elB || '?'})** · ${EL_MEAN[elB] || ''}`);
  out.push('');
  if (fills.length) {
    const txt = fills.map((f) => `**${f.el}(${EL_MEAN[f.el]})**는 ${f.who === 'A' ? A : B} 쪽이 ${f.who === 'A' ? B : A} 쪽에 채워줘요`).join(', ');
    out.push('### 🧩 서로 채워주는 부분');
    out.push(`${txt}. 한쪽에 없던 기운을 상대가 가지고 있어, **부족한 면을 메워주는 조합**이에요. 👍`);
    out.push('');
  }
  if (mbtiA && mbtiB) {
    out.push('### 🧠 MBTI 한 줄');
    out.push(`${A}(**${mbtiA}**) × ${B}(**${mbtiB}**) — 사주 기운과 성격을 함께 보면 관계의 결이 더 또렷해져요. (상세 분석은 프리미엄에서)`);
    out.push('');
  }
  out.push('### 💡 관계 팁');
  if (rt === 'gen') out.push('잘 맞는 만큼 당연하게 여기기 쉬워요. 고마움을 자주 표현하면 오래가요.');
  else if (rt === 'same') out.push('닮아서 편하지만 같은 지점에서 같이 지칠 수 있어요. 서로 다른 취미·사람도 응원해 주세요.');
  else if (rt === 'ctrl') out.push('부딪힐 땐 "누가 맞냐"보다 "역할을 어떻게 나눌까"로 접근하면 긴장이 시너지가 돼요.');
  else out.push('서로의 속도를 존중하면 좋은 흐름을 만들 수 있어요.');
  out.push('');
  out.push('---');
  out.push('🔒 **상세 궁합은 프리미엄에서** — 연애·대화·갈등·미래 흐름까지, 두 사람 사주를 깊게 맞춰 길게 풀어 드려요.');
  out.push('');
  out.push('✨ *무료 요약은 재미로 보는 풀이예요.*');
  return out.join('\n');
}

module.exports = { buildFreeGunghap };
