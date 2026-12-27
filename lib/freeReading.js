'use strict';
// AI 없이(=비용 0) 규칙기반으로 무료 사주 요약을 생성한다.
// computeSaju() 결과를 받아 마크다운 문자열을 반환.

// 10천간(일간)별 성향 템플릿
const DAY_MASTER = {
  갑: { nick: '곧게 자라는 큰 나무 🌳', el: '목', yy: '양',
    desc: '리더십과 추진력이 강하고, 한번 정한 방향으로 곧게 나아가는 사람이에요. 자존심이 세고 원칙을 중시해서 "믿음직하다"는 말을 자주 들어요.' },
  을: { nick: '바람에 유연한 풀·덩굴 🌿', el: '목', yy: '음',
    desc: '부드럽고 사교적이지만 속은 생각보다 질긴 사람이에요. 환경에 잘 적응하고, 휘어질지언정 꺾이지 않는 끈기가 있어요.' },
  병: { nick: '온 세상을 비추는 태양 ☀️', el: '화', yy: '양',
    desc: '밝고 열정적이라 어디서든 눈에 띄는 사람이에요. 표현력이 좋고 분위기를 환하게 만드는 힘이 있어요.' },
  정: { nick: '은은하게 타오르는 촛불 🕯️', el: '화', yy: '음',
    desc: '따뜻하고 섬세해서 주변을 세심하게 챙기는 사람이에요. 조용하지만 깊게 몰입하는 집중력이 매력이에요.' },
  무: { nick: '묵직하게 자리한 큰 산 ⛰️', el: '토', yy: '양',
    desc: '듬직하고 포용력이 커서 사람들이 기대고 싶어 하는 사람이에요. 쉽게 흔들리지 않는 안정감이 큰 무기예요.' },
  기: { nick: '만물을 기르는 기름진 밭 🌾', el: '토', yy: '음',
    desc: '실속 있고 꼼꼼해서 맡은 일을 야무지게 해내는 사람이에요. 돌보고 길러내는 재능이 뛰어나요.' },
  경: { nick: '단단한 원석·강철 🔩', el: '금', yy: '양',
    desc: '결단력과 의리가 강하고 추진력이 좋은 사람이에요. 돌려 말하기보다 직선적으로 승부하는 스타일이에요.' },
  신: { nick: '세공된 보석 💎', el: '금', yy: '음',
    desc: '예리하고 세련돼서 디테일과 완성도를 보는 눈이 뛰어난 사람이에요. 미적 감각과 자기 기준이 분명해요.' },
  임: { nick: '넓게 흐르는 강·바다 🌊', el: '수', yy: '양',
    desc: '포용력과 지혜가 깊고, 큰 흐름을 읽는 통찰이 있는 사람이에요. 상황을 넓게 보는 여유가 강점이에요.' },
  계: { nick: '맑게 스미는 이슬·시냇물 💧', el: '수', yy: '음',
    desc: '섬세하고 직관이 뛰어나, 조용히 스며들듯 영향을 주는 사람이에요. 상상력과 공감 능력이 남달라요.' },
};

const EL_MEANING = { 목: '성장·기획·배려', 화: '열정·표현·확산', 토: '안정·신뢰·중재', 금: '결단·규칙·완성', 수: '지혜·유연·소통' };
const EL_WEAK_TIP = {
  목: '새로운 계획을 작게라도 시작해 보고, 초록(식물·산책)을 가까이하면 좋아요.',
  화: '감정과 의견을 조금 더 표현하고, 사람들과 어울리는 자리를 늘려 보세요.',
  토: '규칙적인 루틴과 나만의 안정 공간을 만들면 중심이 잡혀요.',
  금: '마무리와 정리정돈을 습관으로 들이면 결단력이 자라요.',
  수: '충분한 휴식과 사색 시간, 물 가까이에서 유연함을 채워 보세요.',
};
const EL_STRONG_TIP = {
  목: '벌여놓기보다 "선택과 집중"이 중요해요.',
  화: '열정이 과열되지 않게 가끔 쉼표를 찍어 주세요.',
  토: '고집과 무거움을 조금 내려놓으면 더 가벼워져요.',
  금: '완벽주의를 살짝 풀고 유연함을 더하면 좋아요.',
  수: '생각만 많아지지 않게 실행으로 옮기는 연습이 필요해요.',
};

// 일간 오행별 "통계적으로 흔한" 약점을 콕 집는 저격 멘트 (뜨끔 포인트)
const SNIPE_EL = {
  목: '새 일 벌이는 건 잘하는데 끝맺음에서 흐지부지되는 거, 본인도 알죠? 벌여둔 것 중 절반은 지금 방치 중일걸요.',
  화: '욱했다가 금방 풀리죠? 근데 그 순간 던진 말 한마디가 관계를 깎아먹는데, 정작 본인은 "난 뒤끝 없어"로 넘겨요.',
  토: '겉으론 느긋한데 한번 "아니다" 싶으면 안 움직이죠. 그 고집이 좋은 기회를 몇 번 놓치게 했어요.',
  금: '기준이 높아서 남도 자신도 잘 만족 못 시켜요. "이 정도면 됐지"가 유독 안 되는 타입이에요.',
  수: '생각이 너무 많아서 결정 직전에 자꾸 엎죠? 머릿속 시뮬레이션만 백 번 돌리고 정작 실행은 미뤄요.',
};

const CHO_EL = { // 한글 발음오행(이름 풀이)
  ㄱ: '목', ㄲ: '목', ㅋ: '목', ㄴ: '화', ㄷ: '화', ㄸ: '화', ㄹ: '화', ㅌ: '화',
  ㅇ: '토', ㅎ: '토', ㅅ: '금', ㅆ: '금', ㅈ: '금', ㅉ: '금', ㅊ: '금',
  ㅁ: '수', ㅂ: '수', ㅃ: '수', ㅍ: '수',
};

// MBTI 4축 → 오행 성향 + 한 줄 해석 (사주 × MBTI 융합용)
const MBTI_AXIS = {
  E: { el: '화', label: '외향(E)', line: '에너지를 밖으로 쓰고 사람들 속에서 충전돼요' },
  I: { el: '수', label: '내향(I)', line: '안으로 깊어지고 혼자만의 시간에 충전돼요' },
  N: { el: '목', label: '직관(N)', line: '가능성·큰 그림·아이디어에 먼저 끌려요' },
  S: { el: '토', label: '감각(S)', line: '현실·경험·구체적인 사실에 믿음이 가요' },
  T: { el: '금', label: '사고(T)', line: '논리와 원칙으로 딱 잘라 판단해요' },
  F: { el: '토', label: '감정(F)', line: '사람·관계·마음을 먼저 살피고 조율해요' },
  J: { el: '금', label: '계획(J)', line: '정리·마무리·계획 세우기를 좋아해요' },
  P: { el: '수', label: '유연(P)', line: '열어두고 상황 따라 유연하게 흘러가요' },
};

// 사주 × MBTI 융합 섹션 생성 (유효한 MBTI일 때만)
function mbtiFusion(mbti, { strong, zero, who }) {
  const t = String(mbti || '').toUpperCase().replace(/[^EINSTFJP]/g, '');
  if (t.length !== 4) return null;
  const axes = [t[0], t[1], t[2], t[3]];
  const pairs = ['EI', 'NS', 'TF', 'JP'];
  if (!pairs.every((p, i) => p.includes(axes[i]))) return null;

  const out = [];
  out.push('## 🧩 사주 × MBTI 융합');
  out.push(`**${t}** 유형과 타고난 사주를 겹쳐 봤어요. (성격은 후천, 사주는 선천 — 둘이 만나는 지점이 진짜 ${who}이에요.)`);
  out.push(axes.map((a) => `- ${MBTI_AXIS[a].label} · **${MBTI_AXIS[a].el}** 기운 — ${MBTI_AXIS[a].line}`).join('\n'));

  const mbtiEls = [...new Set(axes.map((a) => MBTI_AXIS[a].el))];
  const amp = mbtiEls.filter((k) => strong.includes(k));
  const fill = mbtiEls.filter((k) => zero.includes(k));

  if (amp.length) {
    out.push(`✨ 사주에서도 강한 **${amp.join('·')}** 기운을 성격까지 같은 방향으로 밀고 있어요 → 이게 ${who}의 **최대 무기**예요. 다만 한쪽으로 쏠릴 수 있으니 반대 기운도 가끔 의식해 보세요.`);
  }
  if (fill.length) {
    out.push(`🧭 사주엔 비어 있던 **${fill.join('·')}** 기운을 MBTI 성향이 스스로 끌어와 채우고 있어요 → 타고난 약점을 성격으로 메우는, 아주 괜찮은 조합이에요.`);
  }
  if (!amp.length && !fill.length) {
    out.push(`사주의 기운과 성격이 서로 다른 영역을 맡아, ${who}은 상황에 따라 **여러 모드를 오가는 멀티형**이에요.`);
  }
  out.push('');
  return out.join('\n');
}

function buildFreeReading(saju, { name, nameInfo, mbti } = {}) {
  const stem = saju.dayMaster && saju.dayMaster.stem;
  const dm = DAY_MASTER[stem] || null;
  const e = saju.elements || {};
  const who = name ? `${name}님` : '당신';

  // 오행 강/약 분석
  const entries = Object.entries(e); // [['목',n],...]
  const max = Math.max(...entries.map(([, n]) => n));
  const strong = entries.filter(([, n]) => n >= 3).map(([k]) => k);
  const zero = entries.filter(([, n]) => n === 0).map(([k]) => k);
  const topEl = entries.filter(([, n]) => n === max).map(([k]) => k);

  const out = [];

  // 한 줄 요약
  out.push('## 👤 한 줄 요약');
  if (dm) {
    out.push(`${who}은 **${dm.nick}** 같은 사람이에요. ${dm.desc}`);
  } else {
    out.push(`${who}의 타고난 기운을 아래에서 살펴볼게요.`);
  }
  out.push('');

  // 🎯 저격 한 줄 — 일간 오행 + 강/약 기반으로 "뜨끔하게" 콕 집기
  if (dm) {
    let empathy;
    if (strong.length) empathy = `타고난 **${strong.join('·')}** 기운이 센 만큼 장점도 크지만, 과하면 딱 그만큼 발목도 잡혀요.`;
    else if (zero.length) empathy = `**${zero.join('·')}** 기운이 비어서, 그 부분이 필요한 순간마다 유독 애를 먹죠.`;
    else empathy = '크게 치우치진 않았는데, 그래서 "내가 뭘 특히 잘하지?" 하고 애매할 때가 있죠.';
    out.push(`**🎯 콕 집어 말하면** — ${empathy} ${SNIPE_EL[dm.el] || ''}`);
    out.push('');
  }

  // 타고난 기질(일간)
  out.push('## 🧬 타고난 기질 (일간을 중심으로)');
  if (dm) {
    out.push(`일간(나 자신을 상징하는 글자)은 **${stem}(${dm.el}·${dm.yy})**이에요. 즉 "${dm.nick}"의 기운을 타고났다는 뜻이에요. ${EL_MEANING[dm.el] ? `${dm.el} 기운은 **${EL_MEANING[dm.el]}**을 상징해요.` : ''}`);
  } else {
    out.push('일간 정보를 계산하지 못했어요.');
  }
  out.push('');

  // 오행 밸런스
  out.push('## 🌈 오행 밸런스');
  out.push(`${who}의 오행 분포는 **목 ${e.목} · 화 ${e.화} · 토 ${e.토} · 금 ${e.금} · 수 ${e.수}** 예요.`);
  if (topEl.length) {
    out.push(`가장 강한 기운은 **${topEl.map((k) => `${k}(${EL_MEANING[k]})`).join(', ')}** 쪽이에요.`);
  }
  if (strong.length) {
    out.push(strong.map((k) => `- **${k} 기운이 강해요**: ${EL_STRONG_TIP[k]}`).join('\n'));
  }
  if (zero.length) {
    out.push(`사주에 **${zero.join('·')} 기운이 비어** 있어요. 이건 부족한 쪽을 채우면 큰 성장 포인트가 돼요:`);
    out.push(zero.map((k) => `- **${k}(${EL_MEANING[k]}) 채우기**: ${EL_WEAK_TIP[k]}`).join('\n'));
  }
  if (!strong.length && !zero.length) {
    out.push('오행이 비교적 고르게 분포해, 어느 한쪽으로 치우치지 않는 균형형이에요.');
  }
  out.push('');

  // 사주 × MBTI 융합 — MBTI 입력 시 (우리만의 킥)
  const fusion = mbtiFusion(mbti, { strong, zero, who });
  if (fusion) out.push(fusion);

  // 이름 풀이(발음오행) — 입력 시
  if (name && nameInfo && nameInfo.per && nameInfo.per.length) {
    out.push('## 🔤 이름 풀이 (발음오행)');
    out.push(`이름 **${name}**의 발음오행은 ${nameInfo.per.map((p) => `**${p.char}=${p.el}**`).join(' · ')} 이에요.`);
    const nameEls = new Set(nameInfo.per.map((p) => p.el));
    const filled = zero.filter((k) => nameEls.has(k));
    if (filled.length) {
      out.push(`특히 사주에 없던 **${filled.join('·')}** 기운을 이름이 직접 채워 주고 있어요 — 이게 **${who}만의 보완 포인트**예요. 👍`);
    } else {
      out.push(`이름의 기운이 타고난 사주 위에 ${who}만의 색을 한 겹 더해 줘요.`);
    }
    out.push('');
  }

  // 유료 안내(업셀)
  out.push('---');
  out.push('🔒 **더 깊은 풀이는 프리미엄에서** — 연애·금전·직업운, 2027 신년 **분기별 전략**, 궁합, 상세 이름 풀이까지 당신 사주만 보고 길게 써 드려요.');
  out.push('');
  out.push('✨ *무료 요약은 재미로 보는 풀이예요.*');

  return out.join('\n');
}

module.exports = { buildFreeReading };
