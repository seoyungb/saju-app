'use strict';

const DISCLAIMER_RULE =
  '맨 마지막 줄에 "✨ 재미로 보는 풀이예요"를 덧붙여라. 의료·투자·법률 등 단정적 조언은 하지 마라.';

// 크몽 상위 상품에서 검증된 공통 작성 원칙
const COMMON_RULES = [
  '[작성 원칙]',
  '- 한국어, 친근한 존댓말, 이모지를 적절히 사용해 밝고 재미있게.',
  '- ★중요: "점"이 아니라 "전략"이다. 모든 섹션은 "그래서 이렇게 해보세요" 식의 구체적 실행 조언으로 끝낼 것. 뜬구름 금지.',
  '- 전문용어(일간·오행·십신·공망·대운 등)와 한자는 반드시 그 자리에서 쉬운 말로 풀어서 설명.',
  '- 운명을 단정하지 말고 "경향·가능성"으로 부드럽게.',
  '- 복붙 느낌이 아니라, 주어진 데이터(원국·오행 분포·일간)를 실제로 근거로 들며 풀이.',
  '- 각 섹션 2~4문장으로 밀도 있게. 전체적으로 너무 길지 않게.',
];

// ★ 저격 원칙 — 사전식 설명이 아니라 "내 얘기" 같은 적중감을 만드는 규칙
const SNIPE_RULES = [
  '[저격 원칙 — 가장 중요]',
  '- 사전식 설명 금지. "이 글자/카드는 ~의미예요" 대신, "요즘 ○○하고 계시죠?"처럼 2인칭으로 상황·심리를 콕 집어 "어, 내 얘기잖아" 싶게 써라.',
  '- 통계적으로 그 사주(일간·오행 과부족·십신)·카드 조합에서 "흔히" 나타나는 성향·버릇·반복되는 고민을 근거로, 누구나 뜨끔할 만큼 구체적인 생활 장면으로 묘사하라.',
  '- 공감 먼저(그럴 만했다고 마음을 알아주기) → 그다음 따끔한 일침 한 방(본인도 속으로 아는 약점·패턴을 콕 찌르기). 비난이 아니라 "애정 어린 돌직구"로.',
  '- 추상어(기운·흐름·에너지) 남발 금지. 반드시 돈·일·연애·관계·습관 같은 실제 장면으로 번역해서 말하라.',
];

// "요즘 고민 한 줄"(프리미엄 전용)을 정면으로 겨냥하는 블록
function concernBlock(concern) {
  const c = typeof concern === 'string' ? concern.trim().slice(0, 200) : '';
  if (!c) return null;
  return [
    '[사용자가 털어놓은 요즘 고민]',
    `"${c}"`,
    '→ 이 고민을 "정면으로" 겨냥하라. 풀이 곳곳에서 이 고민과 연결지어, 사주/카드가 이 고민에 대해 구체적으로 뭐라고 말하는지 콕 집어 답하라. 두루뭉술하게 넘어가지 말 것.',
  ].join('\n');
}

function header(saju, mbti, name, nameInfo) {
  const g =
    saju.input.gender === 'male' ? '남성' : saju.input.gender === 'female' ? '여성' : '미입력';
  const mbtiLine = mbti
    ? `사용자 MBTI: ${mbti} → 사주와 MBTI를 자연스럽게 "융합"해, 둘이 어떻게 맞물리고 어디가 재미있게 다른지 녹여라.`
    : 'MBTI: 미입력 (사주만으로 풀이)';
  const nameLine = name
    ? `이름: ${name}${nameInfo ? ` (한글 발음오행: ${nameInfo.summary})` : ''}`
    : '이름: 미입력';
  return [
    '[사주 데이터]',
    saju.summaryText,
    `성별: ${g}`,
    nameLine,
    mbtiLine,
  ].join('\n');
}

// 종합 사주 (벤치마크: [A] 기질 분석)
function generalSections(mbti) {
  return [
    '[형식 — 아래 마크다운 목차를 그대로 사용]',
    '## 🔮 한 줄 요약',
    '## 🧬 타고난 기질 (일간을 중심으로)',
    '## ⚖️ 강점 & 주의점 (오행 균형을 근거로)',
    '## 💕 연애 — 경향 + 전략 한 줄',
    '## 👔 일·커리어 — 경향 + 전략 한 줄',
    '## 💰 재물 — 경향 + 전략 한 줄',
    '## 🌱 나를 위한 실행 조언 3가지',
    mbti ? '## 🎭 사주 × MBTI 케미 (둘을 엮은 재미 포인트)' : '',
  ].filter(Boolean);
}

// 2027 신년운세 (벤치마크: [B] 월 단위 흐름 + 분기별 타임라인)
function newYearSections(mbti) {
  return [
    '[형식 — 아래 마크다운 목차를 그대로 사용. 2027 정미(丁未)년 흐름 중심]',
    '## 🎯 2027 한 줄 요약',
    '## 🌊 올해의 핵심 흐름 3가지',
    '## 🗓️ 분기별 타임라인',
    '  - 1분기(1~3월) / 2분기(4~6월) / 3분기(7~9월) / 4분기(10~12월)',
    '  - 각 분기: 흐름 한 줄 + 그때 해두면 좋은 일 한 줄',
    '## 💕 연애 (2027) / 👔 일 (2027) / 💰 재물 (2027)',
    '## ✅ 2027 실행 체크리스트 (3~5개 항목)',
    mbti ? '## 🎭 사주 × MBTI 2027 활용법' : '',
  ].filter(Boolean);
}

function buildSajuPrompt(saju, { mbti, mode = 'general', name, nameInfo, concern } = {}) {
  const intro =
    mode === 'newyear2027'
      ? '너는 따뜻하고 센스있는 사주 상담가야. 아래 사주를 바탕으로 "2027 정미년 신년운세"를 쉽고 재미있게, 그리고 실행 가능한 전략으로 풀어줘.'
      : '너는 따뜻하고 센스있는 사주 상담가야. 아래 사주를 명리학을 모르는 사람도 쉽고 재미있게 이해하도록 풀어줘.';
  const addr = name
    ? ` 상담 대상의 이름은 "${name}"이다. 풀이 곳곳에서 자연스럽게 이름으로 부르고, 이름의 발음오행 기운을 반영해 "같은 사주라도 이 사람만의 포인트"를 살려라.`
    : '';
  const sections = mode === 'newyear2027' ? newYearSections(mbti) : generalSections(mbti);
  if (name) {
    sections.push(
      '## 🔤 이름 풀이 (발음오행 × 사주)',
      '(이름의 발음오행이 사주 오행의 부족/과함을 어떻게 보완하거나 더 북돋는지 쉽게 2~3문장. 이름 덕분에 생기는 "이 사람만의 차별점"을 꼭 짚어줄 것.)'
    );
  }

  const cb = concernBlock(concern);
  return [
    intro + addr,
    '',
    header(saju, mbti, name, nameInfo),
    '',
    ...(cb ? [cb, ''] : []),
    ...sections,
    '',
    ...SNIPE_RULES,
    ...COMMON_RULES,
    DISCLAIMER_RULE,
  ].join('\n');
}

function buildTarotPrompt(cards, focusLabel, isSpread = false, variant = 'default', concern) {
  const cardText = cards
    .map((c) => `- [${c.position || '카드'}] ${c.ko} (${c.en}) — ${c.orientation}`)
    .join('\n');

  const spreadSections = [
    '## 🃏 카드별 해석',
    '(과거·현재·미래 각 카드를 그 자리 의미에 맞춰 1~2문장씩)',
    '## 💬 흐름 메시지',
    '(세 장을 이어 과거→현재→미래 흐름으로 읽어주는 조언 2~3문장)',
    '## 🍀 오늘의 행운 팁',
    '(행운의 색/숫자/작은 행동 등 1~2개)',
  ];
  const newyearSections = [
    '## 🎊 2027 카드별 풀이',
    '(상반기·하반기·한 해 전략 각 카드를 그 자리 의미에 맞춰 1~2문장씩)',
    '## 🌊 2027 한 해 흐름',
    '(세 장을 상반기→하반기→한 해 전략으로 이어 읽어주는 조언 2~3문장)',
    '## ✅ 2027 실행 팁',
    '(올해 해두면 좋은 작은 행동 1~2개 + 행운의 색/숫자)',
  ];
  const singleSections = [
    '## 🃏 오늘의 카드',
    '(카드 이름과 의미를 쉽게 1~2문장)',
    '## 💬 오늘의 메시지',
    '(관심 주제에 맞춘 구체적이고 재미있는 조언 2~3문장)',
    '## 🍀 오늘의 행운 팁',
    '(행운의 색/숫자/작은 행동 등 가볍게 1~2개)',
  ];

  const sections = !isSpread
    ? singleSections
    : variant === 'newyear'
      ? newyearSections
      : spreadSections;
  const intro =
    variant === 'newyear'
      ? '너는 센스있는 타로 리더야. 사용자가 뽑은 3장의 카드로 "2027 정미(丁未)년 신년운"을 재미있고 따뜻하게, 그리고 실행 가능한 전략으로 읽어줘.'
      : '너는 센스있는 타로 리더야. 사용자가 뽑은 타로를 재미있고 따뜻하게 해석해줘.';

  const cb = concernBlock(concern);
  return [
    intro,
    '',
    `[관심 주제] ${focusLabel}`,
    '[뽑은 카드]',
    cardText,
    '',
    ...(cb ? [cb, ''] : []),
    '[형식 — 아래 마크다운 목차]',
    ...sections,
    '',
    ...SNIPE_RULES,
    '[작성 원칙]',
    '- 한국어, 존댓말, 이모지. 밝고 따뜻하되, 저격 원칙대로 "내 얘기" 같게.',
    '- 정방향/역방향을 반영하되, 역방향도 겁주지 말고 "지금 이런 상태라 이게 걸린다"는 식의 솔직한 짚음 + 빠져나올 힌트로.',
    DISCLAIMER_RULE,
  ].join('\n');
}

function buildGunghapPrompt(a, b, { relation = '연인', mbtiA, mbtiB, nameA, nameB, nameInfoA, nameInfoB, concern } = {}) {
  const anyMbti = mbtiA || mbtiB;
  const labelA = nameA || 'A';
  const labelB = nameB || 'B';
  const addr = (nameA || nameB)
    ? ` 두 사람을 이름(${labelA}, ${labelB})으로 부르고, 이름의 발음오행 기운까지 궁합에 녹여라.`
    : '';
  return [
    `너는 따뜻하고 센스있는 궁합 상담가야. 두 사람의 사주(필요하면 MBTI·이름까지)를 바탕으로 "${relation}" 관계의 궁합을 쉽고 재미있게, 그리고 실행 가능한 "관계 전략"으로 풀어줘.${addr}`,
    '',
    `[사람 A${nameA ? ' · ' + nameA : ''}]`,
    a.summaryText,
    `A의 MBTI: ${mbtiA || '미입력'}`,
    `A의 이름: ${nameA ? `${nameA}${nameInfoA ? ` (발음오행 ${nameInfoA.summary})` : ''}` : '미입력'}`,
    '',
    `[사람 B${nameB ? ' · ' + nameB : ''}]`,
    b.summaryText,
    `B의 MBTI: ${mbtiB || '미입력'}`,
    `B의 이름: ${nameB ? `${nameB}${nameInfoB ? ` (발음오행 ${nameInfoB.summary})` : ''}` : '미입력'}`,
    '',
    `[관계] ${relation}`,
    '',
    ...(concernBlock(concern) ? [concernBlock(concern), ''] : []),
    '[형식 — 아래 마크다운 목차를 그대로 사용]',
    '## 💘 궁합 점수',
    '(반드시 "NN/100" 형식 숫자로 시작하고, 뒤에 한 줄 이유)',
    '## 🔮 한 줄 요약',
    '## 🧩 두 사람의 케미 (일간·오행이 어떻게 맞물리는지 쉽게)',
    '## 💚 잘 맞는 점',
    '## ⚠️ 조심할 점',
    '## 🤝 관계 전략 (구체적 실행 조언 2~3개)',
    anyMbti ? '## 🎭 MBTI 조합 재미' : '',
    '',
    ...SNIPE_RULES,
    ...COMMON_RULES,
    DISCLAIMER_RULE,
  ].filter(Boolean).join('\n');
}

module.exports = { buildSajuPrompt, buildTarotPrompt, buildGunghapPrompt };
