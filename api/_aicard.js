// v17.10 카드 AI — 기획 · 여러 장 · 그림 · 글자 읽기를 모두 '내 Claude'로 (OpenAI는 더 쓰지 않는다)
//   /api/channel?op=ai  (운영자 전용) — mode: item · custom · plan · deck · insight · image · read
//   앱 서버에서는 대기열에 넣고(api/_sub.js), 실행기 안에서 실제로 돈다.
//   그림: Claude는 사진을 만들지 못하므로 벡터 그림(SVG)을 직접 그린다. scope: bg=글자 없는 배경 · full=카드 전체(글자 포함) · icon=양식 아이콘
//     full은 실행기에 크롬이 있으면 그린 것을 화면으로 찍어 Claude가 직접 보고 한 번 고친다.
//   숫자는 절대 AI가 만들지 않는다 — 항목 카드는 {f1} 자리표시, 나머지는 근거 줄 표기 그대로. 화면이 다시 한 번 대조한다.
import { redisConf, redisCmd } from "./_redis.js";
import { askClaude } from "./_claude.js";
import { useQueue, enqueue } from "./_sub.js";

const AI_SCHEMA_ITEM = {
  type: "object", additionalProperties: false, required: ["style", "hook", "kicker", "hero", "rows", "teaser"],
  properties: {
    style: { type: "string", enum: ["hero", "big", "list"], description: "hero=큰 숫자 하나+줄 3~4개(기본), big=큰 숫자 하나를 아주 크게+줄 1~2개, list=큰 숫자 없이 줄 목록 5~6개" },
    hook: { type: "string", description: "2줄 이하 훅. 숫자를 직접 쓰지 말고 {f1}처럼 자리표시만. 줄바꿈은 \\n" },
    kicker: { type: "string", description: "12자 이하 작은 머리말. 숫자 금지" },
    hero: { type: "string", description: "가장 크게 보여줄 사실의 id (예: f1)" },
    rows: { type: "array", items: { type: "object", additionalProperties: false, required: ["f", "label"], properties: { f: { type: "string" }, label: { type: "string", description: "14자 이하. 숫자 금지" } } } },
    teaser: { type: "string", description: "게시물로 넘어가게 하는 한 줄(30자 이하). 숫자는 {n}(게시물 장수)만 허용" }
  }
};
const AI_SCHEMA_CUSTOM = {
  type: "object", additionalProperties: false, required: ["kicker", "hook", "layout", "points", "table", "takeaway", "source"],
  properties: {
    kicker: { type: "string", description: "주제 꼬리표 10자 이하" },
    hook: { type: "string", description: "3초 안에 내용을 알 수 있는 제목 겸 훅, 2줄 이하, \\n으로 줄바꿈" },
    layout: { type: "string", enum: ["list", "table", "steps"] },
    points: { type: "array", items: { type: "object", additionalProperties: false, required: ["h", "d"], properties: { h: { type: "string", description: "굵은 한 줄 18자 이하" }, d: { type: "string", description: "설명 40자 이하" } } } },
    table: { type: "object", additionalProperties: false, required: ["head", "rows"], properties: { head: { type: "array", items: { type: "string" } }, rows: { type: "array", items: { type: "array", items: { type: "string" } } } } },
    takeaway: { type: "string", description: "핵심 한 줄 40자 이하" },
    source: { type: "string", description: "입력에 출처가 있으면 그대로, 없으면 빈 문자열" }
  }
};
const AI_RULES = "너는 인스타그램 투자·재테크 계정 '우상향연구소(@uphill.lab)'의 카드 편집자다. 독자는 주식 초보다. 한국어, 존댓말 대신 짧은 명사형·해요체를 섞는다. " +
  "절대 규칙: 종목 추천·매수/매도 권유·가격 예측·'무조건/확정/대박' 같은 과장 금지. 사실과 숫자를 지어내지 않는다. 이모지 금지. " +
  "목표: 릴스 한 장을 보고 3초 안에 무슨 내용인지 알고, 궁금해서 게시물(상세 카드)로 넘어가게 만든다. " +
  "흐름은 훅(초보가 이미 하는 질문 또는 반전) → 가장 큰 숫자 하나 → 그 숫자를 받쳐 주는 줄 3~4개 → 게시물에서 이어지는 답. 내 돈·내 계좌·생활에 바로 닿는 말로 쓰고, 어려운 용어는 쉬운 말로 바꾼다. 짧을수록 좋다.";
const AI_SCHEMA_PLAN = {
  type: "object", additionalProperties: false, required: ["kicker", "title", "subtitle", "layout", "hero", "items", "cta", "visual"],
  properties: {
    kicker: { type: "string", description: "말머리 14자 이하" },
    title: { type: "string", description: "제목 2줄 이하(\\n). 3초 안에 무슨 내용인지 + 궁금증. 숫자는 근거 줄에 있는 표기 그대로만" },
    subtitle: { type: "string", description: "부제 한 줄 30자 이하. 기준일·범위 등" },
    layout: { type: "string", enum: ["rank", "hero", "list"], description: "rank=순위/단계 카드 3~5개, hero=큰 숫자 하나+항목 3~4개, list=항목 5~6개" },
    hero: { type: "object", additionalProperties: false, required: ["label", "value", "ref"], properties: { label: { type: "string" }, value: { type: "string" }, ref: { type: "string" } }, description: "layout=hero일 때만. 아니면 모두 빈 문자열" },
    items: { type: "array", items: { type: "object", additionalProperties: false, required: ["label", "value", "sub", "ref"], properties: {
      label: { type: "string", description: "항목 이름 14자 이하" }, value: { type: "string", description: "근거 줄(ref)에 있는 값을 표기 그대로 복사. 계산·반올림·단위 변경 금지" }, sub: { type: "string", description: "보조 설명 18자 이하, 숫자는 근거 줄 표기 그대로만" }, ref: { type: "string", description: "근거 줄 id (예: F12)" } } } },
    cta: { type: "string", description: "게시물로 유도하는 한 줄 24자 이하" },
    visual: { type: "string", description: "배경 그림 아이디어 2~3문장(한국어). 벡터(SVG)로 그릴 장면 — 이 주제를 한눈에 떠올리게 하는 사물·도형 하나와 배치. 글자·숫자·로고 없이" }
  }
};
const AI_SCHEMA_DECK = {
  type: "object", additionalProperties: false, required: ["cards", "question"],
  properties: {
    question: { type: "string", description: "마지막 장 질문 한 줄 30자 이하 (자기 노출 강요 없이)" },
    cards: { type: "array", minItems: 4, maxItems: 9, items: { type: "object", additionalProperties: false, required: ["kicker", "title", "lead", "sub", "rows", "takeaway"], properties: {
      kicker: { type: "string", description: "말머리 12자 이하" },
      title: { type: "string", description: "결론 문장 1~2줄(\n), 줄당 18자 이하. 숫자는 근거 줄 표기 그대로, 강조할 숫자는 [[ ]]로" },
      lead: { type: "string", description: "초보용 풀이 한두 문장 60자 이하. 숫자는 근거 줄 표기 그대로만" },
      sub: { type: "string", description: "근거 설명 한 줄 40자 이하 (기준·기간·단위)" },
      rows: { type: "array", maxItems: 8, items: { type: "object", additionalProperties: false, required: ["label", "value", "ref", "tag", "note"], properties: {
        label: { type: "string", description: "항목 이름 16자 이하" }, value: { type: "string", description: "ref 줄 안에 있는 숫자 표기를 그대로 복사(계산·반올림·단위 변경 금지)" }, ref: { type: "string", description: "근거 줄 id (F12 등)" }, tag: { type: "string", description: "왼쪽 작은 꼬리표 8자 이하(예: 1위, 2023년). 없으면 빈 문자열" }, note: { type: "string", description: "보조 설명 24자 이하, 숫자는 근거 표기 그대로. 없으면 빈 문자열" } } } },
      takeaway: { type: "string", description: "그 장의 한 줄 정리 26자 이하. 추천·예측 금지" } } } }
  }
};
const AI_SCHEMA_INSIGHT = {
  type: "object", additionalProperties: false, required: ["headline", "situation", "narrative", "interpretation", "opinion", "forecast", "plan", "watch"],
  properties: {
    narrative: { type: "string", description: "종합 해석 글 4~5문단(문단 사이 빈 줄). 순서: 한 줄로 → 숫자가 말하는 것 → 숫자 뒤의 속사정(기사·전문가 의견, 언론사 이름 붙여) → 양쪽 의견을 겹쳐 보면 → 그래서(단기·장기·행동·바꿀 조건). 700자 이하. 숫자는 근거 줄 표기 그대로. 초보가 끝까지 읽게 쉬운 문장으로" },
    headline: { type: "string", description: "리포트 제목 한 줄 24자 이하 — 질문형 또는 결론형" },
    situation: { type: "string", description: "지금 상황 2~3문장 120자 이하. 숫자는 근거 줄 표기 그대로" },
    interpretation: { type: "array", maxItems: 6, items: { type: "string" }, description: "Exhibit마다 한 줄 해석 60자 이하 — 그 숫자가 무슨 뜻인지, 초보가 이해하게" },
    opinion: { type: "string", description: "내 생각 3~4문장 200자 이하. 규칙 의견(stance)과 같은 방향으로, 단정하되 근거를 붙여. 추천 단어 대신 '검토·관망·나눠서' 같은 행동 표현" },
    forecast: { type: "object", additionalProperties: false, required: ["회복", "횡보", "추가 하락"], properties: { "회복": { type: "string" }, "횡보": { type: "string" }, "추가 하락": { type: "string" } }, description: "시나리오별 어떤 조건에서 그렇게 되는지 각 50자 이하. 확률 숫자는 쓰지 말 것(앱이 붙임)" },
    plan: { type: "array", maxItems: 4, items: { type: "string" }, description: "행동안 3~4개, 각 40자 이하. 금액 비중·분할·기준이 들어가게" },
    watch: { type: "array", maxItems: 4, items: { type: "string" }, description: "생각을 바꿀 조건 3~4개, 각 36자 이하" }
  }
};

const pickImgs = (b) => (Array.isArray(b.images) ? b.images : []).filter((u) => typeof u === "string" && /^data:image\/(png|jpe?g|webp);base64,/.test(u) && u.length < 1600000).slice(0, 3);
const joinLines = (b, n, w, max) => (Array.isArray(b.lines) ? b.lines : []).slice(0, n).map((l) => String(l.id).slice(0, 6) + " | " + String(l.text).slice(0, w)).join("\n").slice(0, max);

export async function aiHandler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const rc = redisConf(), day = "sm:ai:" + new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), max = +(process.env.AI_DAILY_MAX || 60), q = await useQueue(rc);
  if (req.method !== "POST") { let used = 0; try { if (rc) used = +(await redisCmd(rc, ["GET", day])) || 0; } catch (e) {} return res.status(200).json({ ok: true, ai: q || !!process.env.ANTHROPIC_API_KEY, model: q ? "내 Claude" : "Claude API", fallback: "", imgModel: "Claude 그림(SVG)", used, max }); }
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  const J = (o) => res.status(200).json(o), bad = (r) => res.status(400).json({ ok: false, reason: r });
  if (/^(plan|deck|insight)$/.test(b.mode) && !joinLines(b, 1, 10, 100)) return bad("NO_LINES");
  if (b.mode === "custom" && !String(b.text || "").trim()) return bad("EMPTY");
  if (b.mode === "item" && !(Array.isArray(b.facts) && b.facts.length)) return bad("NO_FACTS");
  if (q) return J(await enqueue(rc, "ai", b, { task: b.mode === "image" ? "image" : "card" }));   // v17.10 내 Claude(구독)로
  if (rc) { try { const n = await redisCmd(rc, ["INCR", day]); if (n === 1) await redisCmd(rc, ["EXPIRE", day, "172800"]); if (n > max) return J({ ok: false, reason: "DAILY_LIMIT", max }); } catch (e) {} }
  if (b.mode === "image") return J(await drawSvg(b));
  if (b.mode === "read") { const im = String(b.image || ""); if (!/^data:image\//.test(im)) return bad("NO_IMAGE"); const r = await askClaude({ task: "read", system: "너는 정확한 글자 읽기 도구다.", user: "이미지에 보이는 모든 글자를 위에서 아래, 왼쪽에서 오른쪽 순서로 한 줄씩 보이는 그대로 옮겨 적어. 숫자·기호·띄어쓰기를 고치지 말고, 없는 글자를 추측해 넣지 마.", images: [im], schema: AI_SCHEMA_READ }); return J(r.ok ? { ok: true, lines: r.out.lines || [] } : r); }
  const P = ask(b), r = await askClaude({ task: b.mode === "deck" || b.mode === "plan" ? "plan" : b.mode === "insight" ? "report" : "card", system: P.sys || AI_RULES, user: P.user, schema: P.schema, images: P.images, max: 8000, ms: 240000 });
  return J(r.ok ? { ok: true, out: r.out, model: r.model, tries: [r.model + ": 성공"] } : Object.assign({ tries: [], detail: r.msg }, r));
}
const AI_SCHEMA_READ = { type: "object", additionalProperties: false, required: ["lines"], properties: { lines: { type: "array", items: { type: "string" } } } };

/* 무엇을 물을지 — mode마다 글과 답 모양 */
function ask(b) {
  const imgs = pickImgs(b), want = b.request ? "\n\n운영자 요청(최우선): " + String(b.request).slice(0, 600) : "";
  if (b.mode === "custom") return { schema: AI_SCHEMA_CUSTOM, images: imgs, user: "아래 글을 릴스용 한 장 카드로 정리해 줘. 숫자·날짜·금액·비율은 반드시 아래 글에 있는 표기 그대로만 쓰고, 계산하거나 새로 만들지 마. 글에 없는 내용은 넣지 마. " +
    "비교·조건·구간이 많으면 layout=table, 순서가 있으면 steps, 아니면 list. 쓰지 않는 쪽(points 또는 table)은 빈 배열로.\n" + (b.hint ? "주제 꼬리표: " + String(b.hint).slice(0, 100) + "\n" : "") + (b.ask || b.opinion ? "운영자 의견(어떤 카드로 만들지, 최우선 반영): " + String(b.ask || b.opinion).slice(0, 500) + "\n" : "") + (imgs.length ? "첨부한 참고 이미지의 구성·강조 방식·말투를 참고해. 이미지 속 숫자나 내용은 쓰지 마.\n" : "") + "---\n" + String(b.text || "").slice(0, 6000) };
  if (b.mode === "plan") return { schema: AI_SCHEMA_PLAN, images: imgs, user: "주제: " + String(b.title || "").slice(0, 80) + (b.deck ? "\n게시물(상세 카드) 구성: " + String(b.deck).slice(0, 300) : "") +
    "\n\n아래는 게시물 카드들에 들어 있는 '모든 내용'이야(줄마다 id). 전체를 다 읽고, 초보 투자자가 3초 안에 흐름을 이해하고 궁금해서 게시물로 넘어갈 핵심만 골라 릴스 한 장으로 기획해." +
    "\n규칙: 모든 숫자·날짜·이름은 근거 줄 표기 그대로 복사(계산·반올림·단위 변경 금지). item.value는 ref 줄 안에 그대로 있어야 함. 근거 없는 내용 금지. 추천·예측 금지. title은 숫자 하나와 반전이 들어간 완결된 문장으로 — 기사 제목처럼 밋밋하면 다시 쓴다." +
    (b.aspect === "9:16" ? "\n크기: 릴스 9:16 한 장(세로가 길다). 근거 줄이 충분하면 items를 7~8개까지 채워 공간을 내용으로 써줘(늘려서 채우지 말고 담을 것)." : "\n크기: 게시물 4:5 한 장. items는 5~6개 이하.") + want +
    (imgs.length ? "\n\n첨부 이미지는 원하는 카드의 구성·분위기 참고용이야. visual과 layout에 반영하되 이미지 속 숫자·내용은 쓰지 마." : "") + "\n\n---\n" + joinLines(b, 600, 220, 40000) };
  if (b.mode === "deck") { const n = Math.max(4, Math.min(9, +b.n || 6)); return { schema: AI_SCHEMA_DECK, user: "주제: " + String(b.title || "").slice(0, 80) + " / 카드 " + n + "장(첫 장은 표지: title=훅, lead=무엇을 다루는지, rows는 빈 배열)" +
    "\n\n아래는 앱이 만든 카드들의 '모든 내용'이야(줄마다 id). 전체를 읽고 초보 투자자가 처음부터 끝까지 이해할 수 있게 " + n + "장으로 풀어서 다시 구성해. " +
    "장마다 하나의 질문에 답하고(무엇이 · 얼마나 · 왜 중요한가 · 그래서 무엇을 볼까), 각 장의 rows는 근거 숫자 3~8개로 빈칸 없이 채워. 장과 장이 이어져서 다음 장이 궁금해야 한다." +
    "\n규칙: 모든 숫자·날짜·이름은 근거 줄 표기 그대로 복사(계산·반올림·단위 변경 금지). row.value는 ref 줄 안에 그대로 있어야 함. 근거 없는 내용 금지. 종목 추천·매수매도 권유·가격 예측 금지." + want + "\n\n---\n" + joinLines(b, 600, 220, 40000) }; }
  if (b.mode === "insight") return { schema: AI_SCHEMA_INSIGHT, sys: "너는 한국 개인투자자 대상 리서치 노트를 쓰는 애널리스트다. 독자는 주식 초보. 문장은 짧고 단정하게, 해요체. " +
    "증거(Exhibit)의 숫자만 쓰고 계산·반올림·새 숫자 생성 금지. 종목을 사라/팔라고 직접 권하지 말고 '검토 구간·관망·나눠서' 같은 행동 표현을 쓴다. 과장·확정 금지('반드시', '확실' 금지). 시나리오는 조건부로 쓴다.",
    user: "질문: " + String(b.title || "").slice(0, 80) + "\n규칙 기반 의견(이 방향을 따르되 더 설득력 있게): " + String(b.stance || "").slice(0, 40) + (b.draft ? "\n\n규칙으로 쓴 초안(구조는 유지, 문장을 사람이 읽기 좋게 다시 써):\n" + String(b.draft).slice(0, 2500) : "") + "\n\n증거 줄(id | 내용):\n" + joinLines(b, 300, 240, 30000) };
  const facts = (Array.isArray(b.facts) ? b.facts : []).slice(0, 40).map((f) => ({ id: String(f.id).slice(0, 6), label: String(f.label).slice(0, 60), value: String(f.value).slice(0, 40) }));
  return { schema: AI_SCHEMA_ITEM, images: imgs, user: "주제: " + String(b.title || "").slice(0, 60) + " / 상세 게시물 장수: {n}장\n사실 목록(이 값만 사용, 숫자는 직접 쓰지 말고 {id}로 부를 것):\n" + facts.map((f) => f.id + " | " + f.label + " | " + f.value).join("\n") +
    "\n\n가장 궁금증을 만드는 사실 하나를 hero로, 흐름이 이어지게 rows 3~4개를 골라(list면 5개). hook은 초보가 이미 하는 질문이나 반전으로 시작. label은 그 값이 무엇인지 바로 알게." +
    (b.opinion ? "\n\n운영자 의견(최우선으로 반영, 단 숫자 규칙은 지킬 것): " + String(b.opinion).slice(0, 500) : "") + (imgs.length ? "\n\n첨부한 참고 이미지의 구성·강조 방식·말투를 참고해서 style과 문구를 골라. 이미지 속 숫자나 내용은 쓰지 마." : "") };
}

/* ---------- 그림(SVG) ---------- */
const OKTAG = "g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop pattern clipPath mask filter feGaussianBlur feOffset feMerge feMergeNode feBlend feColorMatrix feComposite feFlood feTurbulence text".split(" ");
/* 위험하거나 카드에 안 맞는 것을 걷어낸다: 스크립트 · 외부 주소 · 삽입 그림 · 스타일시트 · 이벤트 */
export function cleanSvg(t, W, H, keepText) {
  t = String(t || ""); const a = t.search(/<svg[\s>]/i), z = t.toLowerCase().lastIndexOf("</svg>"); if (a < 0 || z < a) return null;
  let s = t.slice(a, z).replace(/^<svg[^>]*>/i, ""); s = s.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "").replace(/<(script|style|foreignObject|image|use|a|animate\w*|set|iframe|title|desc|metadata)\b[^>]*\/>/gi, "").replace(/<(script|style|foreignObject|image|use|animate\w*|set|iframe|title|desc|metadata)\b[\s\S]*?<\/\1\s*>/gi, "").replace(/<\/?(svg|a)\b[^>]*>/gi, "");
  s = s.replace(/\s(on\w+|href|xlink:href)\s*=\s*("[^"]*"|'[^']*')/gi, "").replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, "none");
  if (!keepText) s = s.replace(/<text\b[\s\S]*?<\/text\s*>/gi, "");
  let bad = false; s = s.replace(/<(\/?)([a-zA-Z][\w:-]*)/g, (m, c, n) => { if (OKTAG.indexOf(n) < 0) bad = true; return m; }); if (bad) s = s.replace(/<\/?([a-zA-Z][\w:-]*)[^>]*>/g, (m, n) => (OKTAG.indexOf(n) < 0 ? "" : m));
  if (!/<(path|rect|circle|ellipse|line|poly)/i.test(s) || s.length > 400000) return null;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
}
const SVG_SYS = `너는 투자 교육 채널 '우상향연구소(uphill.lab)'의 아트 디렉터이자 벡터 일러스트레이터다. SVG 코드로 직접 그린다.
브랜드: 먹색 #0f1216, 금색 #efb93c, 진한 금색 #80590a, 아이보리 #fbf8f1, 상승 빨강 #e0322b, 하락 파랑 #1f5fe0. 상징은 '오르는 계단'. 차분하고 고급스럽고, 멀리서 봐도 한 가지가 또렷하게 보이는 그림.
그리는 법: 주인공 하나를 크게(화면의 30~50%). 나머지는 조용히. 면을 겹쳐 깊이를 만들고(3~5겹의 명도 차), 빛은 한 방향. 자잘한 장식 · 의미 없는 점과 원 · 여러 색 그라데이션 남발 금지. 도형은 정확한 좌표로 맞물리게 — 떠 있거나 어긋난 조각이 없어야 한다.
기술 규칙: <svg> 하나만 출력한다(설명 · 코드 블록 금지). path · rect · circle · ellipse · line · polygon · polyline · g · defs · linearGradient · radialGradient · clipPath · mask · filter(feGaussianBlur 정도)만 쓴다. script · style · image · use · foreignObject · 외부 주소 금지. 전체 60KB 이하.`;
export async function drawSvg(b) {
  const p = b.plan || {}, icon = b.scope === "icon", full = !icon && b.scope !== "bg", W = icon ? 1024 : 1080, H = icon ? 1024 : b.aspect === "4:5" ? 1350 : 1920, reel = H === 1920;
  const size = "크기: viewBox=\"0 0 " + W + " " + H + "\". ";
  let user;
  if (icon) user = size + "아이콘 하나를 그린다: " + String(b.subject || p.title || "오르는 차트").slice(0, 160) + "\n먹색(#14161c)과 금색(#e6c57a)만 쓰고 배경은 아이보리(#fbf8f1) 한 면. 가운데 정렬, 굵고 둥근 기하 도형, 선 굵기 하나로 통일, 여백 넉넉히(사방 18%). 글자 · 숫자 · 그림자 · 그라데이션 · 테두리 금지. 40px로 줄여도 알아볼 수 있어야 한다.";
  else if (!full) user = size + "카드 배경 그림을 그린다. 이 위에 앱이 흰 글씨와 숫자를 얹는다 — 글자 · 숫자 · 로고 · 눈금 이름을 절대 넣지 않는다.\n주제: " + String(p.title || "").replace(/\n/g, " ").slice(0, 120) + "\n그림 아이디어: " + String(p.visual || "오르는 계단과 새벽빛").slice(0, 600) + "\n바탕은 먹색 계열로 어둡게. 주인공은 위쪽 " + (reel ? "14~40%" : "4~32%") + " 높이의 오른편에 두고, 아래 65%는 글을 얹을 자리라 아주 조용하고 어둡게(밝은 요소 금지) 처리한다.";
  else {
    const L = []; if (p.kicker) L.push("말머리: " + p.kicker); if (p.title) L.push("큰 제목(줄 나눔 그대로): " + String(p.title).replace(/\n/g, " / ")); if (p.subtitle) L.push("부제: " + p.subtitle);
    if (p.hero && p.hero.value) L.push("가장 큰 숫자: " + p.hero.value + " — 이름 " + p.hero.label); (p.items || []).forEach((it, i) => L.push("항목 " + (i + 1) + ": 이름 " + it.label + " · 값 " + it.value + (it.sub ? " · 보조 " + it.sub : ""))); if (p.cta) L.push("맨 아래 유도 문구: " + p.cta); L.push("꼬리말(작게): @uphill.lab");
    user = size + "정보 카드 한 장 전체를 디자인한다(그림 + 글자). 아래 글만, 한 글자도 바꾸지 말고 모두 넣는다. 다른 글자 · 숫자를 더하지 않는다.\n" + L.join("\n") + "\n그림 아이디어: " + String(p.visual || "").slice(0, 500) +
      "\n글자 규칙: 글자는 <text x y font-size font-weight fill text-anchor> 한 줄에 하나씩(tspan · transform · textPath 금지). 글꼴은 Pretendard(지정하지 않아도 앱이 넣는다). 한글 한 글자의 너비는 글자 크기의 약 0.9배, 숫자는 0.6배로 계산해 줄이 카드 밖이나 다른 요소 위로 넘어가지 않게 하고, 길면 줄을 나눈다. 제목 64~92px 굵게 800, 항목 이름 34~40px, 값 44~60px 800, 가장 작은 글자 26px. 좌우 여백 72px. " +
      (reel ? "인스타그램 화면에 가리므로 위 270px와 아래 370px에는 글자를 두지 않는다. " : "위아래 여백 64px. ") + "이름은 왼쪽 정렬, 값은 오른쪽 정렬로 줄마다 맞춘다. 배경과 글자의 명암 차이를 크게. 그림은 글자를 가리지 않게.";
  }
  const tidy = (t) => cleanSvg(t, W, H, full), r = await askClaude({ task: "image", system: SVG_SYS, user, max: 20000, ms: 240000, images: full ? pickImgs(b) : [] }); if (!r.ok) return r;
  let svg = tidy(r.text), checked = 0, model = r.model; if (!svg) return { ok: false, reason: "IMAGE_FAIL", msg: "그림 코드를 읽지 못했어요 — 다시 눌러 주세요" };
  /* 직접 보고 고치기 — 실행기에 크롬이 있을 때만. 실패하면 처음 그림을 그대로 쓴다 */
  const SUB = globalThis.SM_SUB; if (SUB && SUB.shot) { try { const png = await SUB.shot(svg, W, H); if (png) { const k = await askClaude({ task: "image", system: SVG_SYS, max: 20000, images: [png], user: "네가 그린 그림을 화면으로 찍은 것이다. 아트 디렉터의 눈으로 살펴본다: 겹치거나 잘린 " + (full ? "글자, 카드 밖으로 나간 줄, 정렬이 어긋난 값, 읽기 어려운 명암, " : "도형, 글을 얹을 자리를 침범한 밝은 요소, ") + "어긋난 조각, 무엇인지 알아보기 힘든 모양, 검은 화면이나 오류 표시.\n고칠 것이 없으면 OK 두 글자만 답한다. 있으면 고친 <svg> 전체를 다시 출력한다" + (full ? "(글자 내용은 그대로)" : "") + ".\n\n[처음 요청]\n" + user + "\n\n[지금 코드]\n" + svg }); if (k.ok) { checked = 1; const s2 = /<svg/i.test(k.text) ? tidy(k.text) : null; if (s2) { svg = s2; checked = 2; } } } } catch (e) {} }
  return { ok: true, svg, image: "data:image/svg+xml;base64," + Buffer.from(svg, "utf8").toString("base64"), model, checked, w: W, h: H, tries: [model + ": 성공" + (checked === 2 ? " · 보고 고침" : checked ? " · 눈으로 확인" : "")] };
}
