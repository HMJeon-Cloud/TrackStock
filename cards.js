/* ============================================================
   카드 뉴스 (v7.0) — 우상향연구소(@uphill.lab) 인스타·스레드용 1080×1350(4:5)
   디자인: 계정 브랜드인 블랙 & 골드. 모든 카드가 같은 틀(로고·꼬리표·제목·바닥)이라 피드에 쌓이면 한 세트로 보인다.
   인스타 프로필 격자는 4:5 게시물을 3:4로 잘라 보여주므로(좌우 약 34px) 글자는 좌우 96px 안쪽에만 둔다.
   한 장에 메시지 하나: 큰 제목이 "이 카드가 말하려는 것", 금색 글씨가 핵심 숫자.
   ============================================================ */
var CARD = { W: 1080, H: 1350, PAD: 64, HEAD: 286 };   // TrackApt 카드와 같은 틀: 남색 머리 + 베이지 바탕 + 흰 박스 (v8.4: 머리를 300→256으로 줄여 본문 공간 확보)
/* 카드 성격: regular = 정기(한 주·한 달 정리/예상, 채널) 남색 머리 / event = 이벤트성(오늘의 브리핑·전일 정리) 검정 머리 + 금색 꼬리표 */
var CARD_STYLE = "regular";
/* v9.5 시장 구분: 하루 3번(국내·미국·코인) 올리는 카드가 한눈에 구별되게 — 머리 색 + 왼쪽 띠 + 큰 시장 배지 + 마감 날짜 */
var CARD_MKT = null;   // { k: "kr"|"us"|"coin", name, date } — cardsOpen이 채우고 끝나면 비운다
var CARD_MKT_C = {
  kr:   { name: "국내", c: "#e5484d", h1: "#2b0d10", h2: "#4a1419" },
  us:   { name: "미국", c: "#3b82f6", h1: "#0a1630", h2: "#14305e" },
  coin: { name: "코인", c: "#f5a524", h1: "#1d1404", h2: "#3d2a07" }
};
function cMktInfo(R) {
  var k = R && R.market; if (!CARD_MKT_C[k]) return null;
  var d = "";
  if (k === "kr" && R.asOfKr) d = cDate(R.asOfKr - 9 * 3600e3 + 1) + " 마감";
  else if (k === "us" && R.asOfUs) d = cDate(R.asOfUs) + " 마감";
  else if (k === "coin") { var x = briefState.recent && briefState.recent.symbols && briefState.recent.symbols["BTC-USD"]; if (x && x.t && x.t.length) { var lt = x.t[x.t.length - 1] * 1000; d = cDate(Math.floor(lt / 86400e3) * 86400e3 + 86400e3 - 9 * 3600e3 + 60e3) + " 9시 마감"; } }
  return { k: k, name: CARD_MKT_C[k].name, date: d, c: CARD_MKT_C[k].c, h1: CARD_MKT_C[k].h1, h2: CARD_MKT_C[k].h2 };
}
var CARD_SERIES = "";   // 머리 오른쪽 위 작은 시리즈 표시 (예: "WEEKLY REVIEW · 2026 W41")
var CARD_C = {   // v17.00 색은 ulkit.js와 같은 값
  navy: "#0f1216", navy2: "#2b3038", bg: "#ffffff", box: "#f3f4f6", line: "#e4e5e8",
  txt: "#0f1216", txt2: "#3a414c", sub: "#59606c", onNavy: "#ffffff", onNavy2: "#b7bcc6",
  up: "#e0322b", down: "#1f5fe0", gold: "#efb93c", gold2: "#efb93c", goldDim: "#fdf1d3",
  soft: "#e9ebee", tile: "#f3f4f6", tagBg: "rgba(255,255,255,0.14)"
};
CARD_C.black = "#0f1216"; CARD_C.black2 = "#2b3038";
CARD_C.accent = CARD_C.gold; CARD_C.warmTxt = "#80590a"; CARD_C.warm = CARD_C.goldDim; CARD_C.card = CARD_C.box;
var CARD_FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
var CARD_TXT = "";   // 그린 글자 모음 — 웹폰트가 필요한 글자만 내려받으므로, 한 번 그려 글자를 모은 뒤 폰트를 받고 다시 그린다

function cPct(x, d) { if (x == null || !isFinite(x)) return "-"; d = d == null ? 2 : d; var v = (x * 100).toFixed(d); if (parseFloat(v) === 0) v = (0).toFixed(d); return (parseFloat(v) > 0 ? "+" : "") + v + "%"; }
function cCol(x) { return x > 0 ? CARD_C.up : x < 0 ? CARD_C.down : CARD_C.sub; }
function cDate(ms) { var d = new Date((ms || Date.now()) + 9 * 3600 * 1000); return (d.getUTCMonth() + 1) + "." + d.getUTCDate() + "(" + "일월화수목금토"[d.getUTCDay()] + ")"; }   // 한국 시간 기준
function cMan(v) {   // 원 → "3,120만원" / "1.24억원"
  if (v == null || !isFinite(v)) return "-";
  if (Math.abs(v) >= 1e8) return (v / 1e8).toFixed(v >= 1e9 ? 1 : 2).replace(/\.?0+$/, "") + "억원";
  return Math.round(v / 1e4).toLocaleString("en-US") + "만원";
}
/* 주가 표기: 국내 원, 미국·코인 $, 지수는 포인트, 환율은 원 */
function cPrice(sym, v) {
  if (v == null || !isFinite(v)) return "";
  function f(x, d) { return Number(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  if (/=X$/.test(sym)) return f(v, v >= 100 ? 1 : 2) + "원";
  if (/^\^/.test(sym)) return f(v, sym === "^VIX" ? 1 : 2);
  if (/\.K[SQ]$/.test(sym)) return f(Math.round(v), 0) + "원";
  if (v < 0.01) return "$" + Number(v.toPrecision(3)).toFixed(Math.min(12, Math.max(4, -Math.floor(Math.log10(v)) + 2)));   // 시바이누·페페 같은 아주 작은 가격
  return "$" + f(v, v >= 1000 ? 0 : v >= 1 ? 2 : 4);
}
function cLast(sym) {   // 최근 90일 데이터의 마지막 종가 (실제 가격, 수정주가 아님)
  var r = (typeof chState !== "undefined" && chState.recent) || (typeof briefState !== "undefined" && briefState.recent);
  var d = r && r.symbols && r.symbols[sym]; if (!d || !d.c) return null;
  for (var i = d.c.length - 1; i >= 0; i--) if (d.c[i] != null) return d.c[i];
  return null;
}
function cNm(sym) { return typeof chName === "function" ? chName(sym) : sym; }

/* ---------- 그리기 도구 (TrackApt 카드 틀) ---------- */
var CARD_SNS = "@uphill.lab";
function cRound(g, x, y, w, h, r, fill, stroke) {
  r = Math.min(r, h / 2, w / 2);
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
}
/* 옅은 회색 판(그림자·테두리 없음) */
function cBox(g, x, y, w, h, r) { cRound(g, x, y, w, h, Math.min(r || 14, 14), CARD_C.box); }
function cFont(g, size, weight) { g.font = (weight || 400) + " " + size + "px " + CARD_FONT; }
function cW(g, s, size, weight) { cFont(g, size, weight); return g.measureText(s).width; }
/* v10.4 말줄임(…) 없이: cFit은 글자를 자르지 않고 '이 폭에 맞춰 달라'는 표시만 남긴다.
   cText가 그 표시를 보면 글자 크기를 조금(최대 22%) 줄이고, 그래도 넘치면 글자 폭을 좁혀(가로 압축) 전부 그린다. */
var CARD_FIT = null;
function cText(g, s, x, y, size, weight, color, align) {
  s = String(s); CARD_TXT += s; var mw = null;
  if (CARD_FIT && CARD_FIT.s === s) { mw = CARD_FIT.w; CARD_FIT = null; }
  cFont(g, size, weight);
  if (mw) { var sz = size, w = g.measureText(s).width; while (w > mw && sz > Math.max(12, size * 0.78)) { sz -= 1; cFont(g, sz, weight); w = g.measureText(s).width; } if (w <= mw) mw = null; }
  g.fillStyle = color || CARD_C.txt; g.textAlign = align || "left";
  if (mw) g.fillText(s, x, y, mw); else g.fillText(s, x, y);
}
function cFit(g, s, maxW, size, weight) { s = String(s); cFont(g, size, weight); if (g.measureText(s).width <= maxW) return s; CARD_FIT = { s: s, w: maxW }; return s; }
/* v17.00 줄바꿈은 낱말 단위로(낱말이 칸보다 길 때만 글자 단위) */
function cWrapLines(g, s, maxW, size, weight) {
  cFont(g, size, weight); var out = [], line = "", w = function (t) { return g.measureText(t).width; };
  String(s).split(/(?<= )/).forEach(function (wd) {
    if (w((line + wd).replace(/ +$/, "")) <= maxW) { line += wd; return; }
    if (line) { out.push(line.replace(/ +$/, "")); line = ""; }
    if (w(wd.replace(/ +$/, "")) <= maxW) { line = wd; return; }
    wd.split("").forEach(function (ch) { if (w(line + ch) > maxW && line) { out.push(line); line = ch; } else line += ch; });
  });
  if (line) out.push(line.replace(/ +$/, "")); return out.length ? out : [""];
}
function cWrap(g, s, x, y, maxW, size, weight, color, lh, maxLines, align) {
  function split(sz) { return cWrapLines(g, s, maxW, sz, weight); }
  var sz = size, lines = split(sz);
  if (maxLines) { while (lines.length > maxLines && sz > Math.max(12, size * 0.8)) { sz -= 1; lines = split(sz); } }   // v10.4: 자르지 않고 글자를 조금 줄인다
  if (maxLines && lines.length > maxLines) { var rest = lines.slice(maxLines - 1).join(""); lines = lines.slice(0, maxLines - 1); lines.push(rest); }   // 그래도 넘치면 마지막 줄을 가로로 좁혀 전부
  var L = lh ? lh * sz / size : sz * 1.45;
  lines.forEach(function (l, k) { cFont(g, sz, weight); if (g.measureText(l).width > maxW) CARD_FIT = { s: l, w: maxW }; cText(g, l, x, y + k * L, sz, weight, color, align); });
  return y + lines.length * L;
}
/* 강조: [[…]] 부분에 금색 형광펜 */
function cPlain(s) { return String(s).replace(/\[\[|\]\]/g, ""); }
function cRich(g, s, x, y, size, weight, color, hi) {
  if (hi === true || hi === UL.C.gold || (color && /^#(f|e)/i.test(color))) return ulRich(g, s, x, y, size, weight, color, true);   // 먹 바탕 위 글씨
  return ulRich(g, s, x, y, size, weight, color || CARD_C.txt, false);
}
/* ---------- v17.00 틀: 흰 바탕 · 로고 · 올라가는 계단(쪽) · 큰 결론 제목 ---------- */
var CARD_BAND = 72, CARD_FOOT = 80, CARD_HI = "#80590a";
function cBrandMark(g, x, y, sz) { ulMark(g, x, y, sz); }
function cUphill(g, x, y, w) { g.fillStyle = CARD_C.txt; g.fillRect(x, y, w, 3); }
function cNew() {
  cFlush(); var cv = document.createElement("canvas"); cv.width = CARD.W; cv.height = CARD.H;
  var g = cv.getContext("2d"); g.textBaseline = "alphabetic"; ulPaper(g, CARD.W, CARD.H);
  return { cv: cv, g: g, y: CARD.HEAD + 24 };
}
/* 표지 그림에 쓸 숫자 모으기: 한 장에 그린 줄(이름 ↔ %)을 묶어 둔다 */
function cFlush() { var b = UL.rowBuf || []; if (b.length >= 3) ulLog("bars", b); UL.rowBuf = []; }
function cLogo(g, x) { ulMark(g, x, 17, 38); cText(g, "우상향연구소", x + 52, 46, 25, 800, "#ffffff"); }
/* 제목: 한 줄이면 크게, 길면 두 줄로 고르게 */
function cTitle(g, title, y, maxSize) {
  var W = CARD.W - CARD.PAD * 2, T = Array.isArray(title) ? title : [title], F = ulFit(g, T, W, 134, maxSize && maxSize < 64 ? 64 : maxSize || 64, 36, 900, 1.2), h = F.lines.length * F.lh, y0 = 146 + Math.max(0, (CARD.HEAD - 146 - h) * 0.35) + F.size * 0.92;
  F.lines.forEach(function (l, i) { ulRich(g, l, CARD.PAD, y0 + i * F.lh, F.size, 900, CARD_C.txt, false); });
  return y0 + (F.lines.length - 1) * F.lh + 24;
}
var CARD_UNIT = "";   // "코인"이면 제목·부제의 '종목'을 '코인'으로 (코인 브리핑)
var CARD_TAG = { "TODAY'S TOP 5": "오늘의 이슈", "WEEKLY TOP 5": "이번 주 이슈", "MONTHLY TOP 5": "이번 달 이슈", "DAILY BRIEF": "오늘 시장", "MONEY FLOW": "업종 흐름", "TOP MOVERS": "급등 · 급락", "HOT": "돈이 몰린 곳", "NUMBERS · 세일": "고점 대비 할인", "NUMBERS · 분포": "고점과의 거리", "NUMBERS · 종목": "숫자 뒤의 종목", "MOOD": "시장 심리", "US MARKET": "미국 증시", "MDD": "고점 대비 하락", "ALLOCATION": "자산 배분", "BACKTEST": "과거 성과", "HISTORY": "과거 사례", "POLICY": "정책", "WEEKLY REVIEW": "한 주 정리", "WEEKLY PREVIEW": "한 주 예상", "MONTHLY REVIEW": "한 달 정리", "MONTHLY PREVIEW": "한 달 예상" };
function cTagKo(t) { t = String(t || "").trim(); if (CARD_TAG[t]) return CARD_TAG[t]; var k = Object.keys(CARD_TAG).filter(function (x) { return t.indexOf(x) === 0; }).sort(function (a, b) { return b.length - a.length; })[0]; return k ? CARD_TAG[k] + t.slice(k.length) : t; }
function cHead(c, tag, title, sub, page, total) {
  var g = c.g, P = CARD.PAD;
  if (CARD_UNIT === "코인") { if (typeof title === "string") title = title.replace(/종목/g, "코인"); if (sub) sub = String(sub).replace(/종목/g, "코인"); }
  var m = String(tag || "").match(/^(.*?)\s*·\s*([0-9]{1,2}\.[0-9]{1,2}\([일월화수목금토]\)[^·]*)$/), tagTxt = m ? m[1] : tag, dateTxt = CARD_MKT && CARD_MKT.date ? CARD_MKT.date : m ? m[2] : "";
  ulTop(g, { page: page ? page + (UL.pgOff || 0) : 0, total: total ? total + (UL.totAdd || 0) : 0, date: dateTxt, mkt: CARD_MKT ? { name: CARD_MKT.name, c: CARD_MKT.c } : null });
  if (tagTxt) ulTxt(g, cTagKo(tagTxt), P, 132, CARD.W - P * 2, 25, 700, CARD_HI);
  c.y = CARD.HEAD + 24;
  if (!title) return;
  c.title = title; if (UL.heads) UL.heads.push(Array.isArray(title) ? title.join(" ") : title);
  cTitle(g, title, 190); g.fillStyle = CARD_C.txt; g.fillRect(P, CARD.HEAD, CARD.W - P * 2, 3);
  if (sub) cSummary(c, sub); else c.y += 6;
}
/* 제목 아래 설명(기준·읽는 순서) */
function cSummary(c, text, color) {
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, F = ulFit(g, [cPlain(text)], W, 84, 27, 22, 500, 1.42);
  F.lines.slice(0, 3).forEach(function (l, i) { cText(g, l, P, c.y + 22 + i * F.lh, F.size, 500, color || CARD_C.sub); });
  c.y += 22 + F.lines.length * F.lh + 4;
}
/* 큰 숫자·단어로 시작하는 장 */
function cHero(c, tag, small, big, bigColor, sub, page, total) {
  var g = c.g, P = CARD.PAD; cHead(c, String(tag || "").match(/·\s*[0-9]{1,2}\.[0-9]/) ? "·" + String(tag).replace(/^.*?·\s*(?=[0-9]{1,2}\.)/, " ") : "", "", null, page, total);
  ulTxt(g, small, P, 138, CARD.W - P * 2, 31, 600, CARD_C.sub);
  var size = 112; while (size > 52 && ulW(g, big, size, 900) > CARD.W - P * 2) size -= 4;
  ulText(g, big, P - 2, 254, size, 900, bigColor === CARD_C.up || bigColor === CARD_C.down ? bigColor : CARD_C.txt); if (UL.heads) UL.heads.push(small + " " + big);
  g.fillStyle = CARD_C.txt; g.fillRect(P, CARD.HEAD, CARD.W - P * 2, 3); c.y = CARD.HEAD + 24;
  if (sub) cSummary(c, sub);
}
function cFoot(c, note, tipKey) {
  cFlush(); if (tipKey && !c.noTip) cFill(c, CARD_TIP[tipKey]);
  ulFoot(c.g, (/^출처:/.test(note || "") ? "" : "StockMind 집계 · ") + (note || "종가 기준").replace(/ · 투자 조언 아님$/, ""), { H: CARD.H });
}
function cMark(g, rx, y) { cText(g, "@uphill.lab", rx, y, 23, 800, UL.C.gold, "right"); }
/* 브리핑·채널·정기 묶음 앞뒤에 표지와 마무리를 붙인다. make: 카드 목록을 만드는 함수 */
function ulDeckWrap(make, o) {
  if (!o || !o.hook) return make();
  var cover = ulCover(Object.assign({ H: CARD.H }, o)), list; UL.pgOff = 1; UL.totAdd = 2; UL.rowBuf = [];
  try { list = make() || []; } finally { UL.pgOff = 0; UL.totAdd = 0; }
  if (!list.length) { UL.cover = null; return list; }
  cFlush(); var heads = UL.heads.slice(); if (typeof o.hook === "function") { var hk = o.hook(heads); UL.cover.o.hook = Array.isArray(hk) ? hk : [hk || (heads[0] || "")]; } ulCoverDone(list.length + 2); UL.heads = heads;
  return [{ name: "0_표지", cv: cover }].concat(list, [{ name: "9_마무리", cv: ulClose(o.ask || "오늘 숫자 중 가장 의외였던 건 뭐였나요?", ["저장해 두고 내일 숫자와 비교해 보세요."], o.follow, CARD.H) }]);
}
/* 오늘 시장 표지 문장 — 지수와 '오른 종목 비율'이 어긋나면 그 어긋남을 앞에 세운다(사실만) */
function cBriefHook(R) {
  if (!R) return null; var t = R.uniTemp || R.temp || {}, i = (R.indexRow || [])[0], u = R.market === "coin" ? "코인" : "종목", off = !!R.marketWideOff || t.empty || !isFinite(t.upPct), up = off ? null : t.upPct, n10 = up == null ? 0 : Math.round(up * 10);
  if (!i) return up == null ? null : ["오른 " + u + "은", "[[" + Math.round(up * 100) + "%]]였다"];
  var p = cPct(i.ret), nm = i.name;
  if (up == null) return [nbJosa(nm, "이/가") + " [[" + p + "]]", "오늘 시장에서 무슨 일이?"];
  var ten = u + " 10개 중 ";
  if (i.ret >= 0) return up < 0.55 ? [nm + " [[" + p + "]],", ten + "오른 건 [[" + n10 + "개]]"] : [nm + " [[" + p + "]],", ten + "[[" + n10 + "개]]가 올랐다"];
  return up > 0.45 ? [nm + " [[" + p + "]],", "그래도 " + ten + "[[" + n10 + "개]]는 올랐다"] : [nm + " [[" + p + "]],", ten + "[[" + (10 - n10) + "개]]가 내렸다"];
}
function cChannelCover() { var R = typeof chState !== "undefined" ? chState.brief : null, h = cBriefHook(R); return h ? { small: cDate(Date.now()) + " 채널 정리", hook: h, sub: "간밤 미국 · 고점 대비 위치 · 자산 배분 · 닮은 과거까지 한 묶음", ask: "지금 비중, 그대로 두시나요?" } : null; }
/* 정기·정책 묶음 표지: 묶음 안에서 가장 앞선 결론을 그대로 표지 문장으로 쓴다 */
function cPerCover(kind) {
  var S = PER_SETS[kind]; if (!S) return null; var w = null; try { w = perWindow(kind); } catch (e) {}
  return { small: cTagKo(S.tag) + (w && w.txt ? " · " + String(w.txt).replace(/\s*\(.*\)$/, "") : ""), hook: function (H) { var a = H.filter(function (x) { return /볼 것/.test(x); })[0]; return S.mode ? H[0] : a || H[0]; }, sub: S.mode ? "지나간 " + (S.mode === "week" ? "한 주" : "한 달") + "를 자산 · 업종 · 종목 순서로 숫자만 정리했어요" : "일정 · 지금 위치 · 지난 흐름을 보고 미리 준비해요", ask: S.mode ? "가장 기억에 남는 움직임은 뭐였나요?" : "가장 신경 쓰이는 일정은 뭔가요?" };
}
function cBriefCover(R) { var h = cBriefHook(R), M = R && cMktInfo(R); return h ? { small: (M ? M.name + " 시장 · " + M.date : cDate((R && (R.asOfUs || R.asOfKr)) || Date.now()) + " 시장 정리"), hook: h, sub: "지수 · 업종 · 급등락 · 거래대금을 한 번에 넘겨 보는 오늘의 시장 정리", ask: "오늘 숫자 중 가장 의외였던 건 뭐였나요?" } : null; }
/* 한 줄: [순위.] 이름(굵게) · 회색 부가 · 주가 | 오른쪽 큰 값 — 각 줄이 흰 박스 */
function cRow(c, name, val, color, opt) {
  opt = opt || {}; var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, h = Math.max(50, (opt.h || 76)), rh = h - 6, cy = c.y + rh / 2, fs = Math.min(36, Math.max(25, Math.round(h * 0.38))), ms = Math.min(25, Math.max(20, fs - 8)), v = ulNum(val);
  if (UL.rowBuf && v != null) UL.rowBuf.push({ l: cPlain(String(name)), v: v, txt: String(val) });
  if (opt.hi) { cRound(g, P - 14, c.y, W + 28, rh, 12, UL.C.goldSoft); }
  else if (opt.bar != null) { g.fillStyle = color === CARD_C.up ? UL.C.upSoft : color === CARD_C.down ? UL.C.downSoft : UL.C.panel; g.fillRect(P, c.y, Math.max(8, Math.min(1, Math.abs(opt.bar)) * W), rh); }
  else { g.fillStyle = CARD_C.line; g.fillRect(P, c.y + h - 3, W, 2); }
  var nx = P + (opt.bar != null && !opt.hi ? 14 : 0), by = cy + fs * 0.36;
  if (opt.rank != null) { cText(g, String(opt.rank), nx, by, fs - 3, 800, opt.rank <= 3 ? CARD_HI : UL.C.mute); nx += Math.max(38, cW(g, String(opt.rank), fs - 3, 800) + 16); }
  var vf = Math.min(44, fs + 7), vw = Math.max(opt.valW ? opt.valW * 0.8 : 0, ulW(g, val, vf, 800)); ulText(g, val, P + W - (opt.bar != null ? 10 : 0), cy + vf * 0.36, vf, 800, color || CARD_C.txt, "right");
  var avail = P + W - vw - 32 - nx, meta = [opt.mid, opt.price].filter(Boolean).join(" · "), nw = ulW(g, name, fs, 700);
  if (meta && h >= 94) { ulTxt(g, name, nx, cy - 4, avail, fs, 700, CARD_C.txt); ulTxt(g, meta, nx, cy + ms + 7, avail, ms, 500, CARD_C.sub); }
  else if (meta && nw + 16 + cW(g, meta, ms, 500) <= avail) { ulText(g, name, nx, by, fs, 700, CARD_C.txt); cText(g, meta, nx + nw + 16, by - 1, ms, 500, CARD_C.sub); }
  else if (meta && nw < avail * 0.6) { ulText(g, name, nx, by, fs, 700, CARD_C.txt); ulTxt(g, meta, nx + nw + 16, by - 1, avail - nw - 16, ms, 500, CARD_C.sub); }
  else ulTxt(g, name, nx, by, avail, fs, 700, CARD_C.txt);
  c.y += h + (opt.gap || 0);
}
function cColHead(c, cols) { cols.forEach(function (x) { cText(c.g, x[0], x[1] - 24, c.y + 4, 22, 700, CARD_C.sub, "right"); }); c.y += 16; }
function cTiles(c, tiles) {   // 2×N 숫자 타일
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, gap = 16, tw = (W - gap) / 2, th = 170;
  tiles.forEach(function (t, i) {
    var x = P + (i % 2) * (tw + gap), y = c.y + Math.floor(i / 2) * (th + gap); cBox(g, x, y, tw, th, 14);
    ulTxt(g, t.v, x + 28, y + 82, tw - 50, 62, 800, t.color || CARD_C.navy); var F = ulFit(g, [String(t.l)], tw - 56, 62, 25, 21, 500, 1.25); F.lines.slice(0, 2).forEach(function (l, k) { cText(g, l, x + 28, y + 122 + k * F.lh, F.size, 500, CARD_C.sub); });
  });
  c.y += Math.ceil(tiles.length / 2) * (th + gap);
}
/* 표: head=["구분","10년",...], rows=[["2천만원 이하","2.85%",...],...]. 첫 열은 왼쪽 정렬·굵게, 나머지는 가운데. [[..]]는 금색 강조. opt: {w:[비율...], rowH, fs, hi:[행번호]} */
function cTable(c, head, rows, opt) {
  opt = opt || {}; var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, n = head.length, ratio = opt.w || head.map(function (_, i) { return i === 0 ? 1.6 : 1; }), sum = ratio.reduce(function (a, b) { return a + b; }, 0);
  var cw = ratio.map(function (r) { return W * r / sum; }), rh = opt.rowH || 58, fs = Math.max(opt.fs || 26, 24), hh = Math.min(rh, 58), x = P;
  head.forEach(function (h, i) { ulTxt(g, h, i === 0 ? x : x + cw[i] - 6, c.y + hh / 2 + 9, cw[i] - 14, Math.max(22, fs - 3), 700, CARD_C.sub, i === 0 ? "left" : "right"); x += cw[i]; });
  g.fillStyle = CARD_C.txt; g.fillRect(P, c.y + hh - 2, W, 3);
  rows.forEach(function (r, ri) {
    var y = c.y + hh + ri * rh; if (opt.hi && opt.hi.indexOf(ri) >= 0) cRound(g, P - 14, y + 3, W + 28, rh - 6, 10, UL.C.goldSoft); x = P;
    r.forEach(function (v, i) { var gold = /\[\[/.test(String(v)), t = cPlain(String(v)), col = i && /^[+▲]/.test(t) ? CARD_C.up : i && /^[-▼−]\S/.test(t) ? CARD_C.down : CARD_C.txt; ulTxt(g, t, i === 0 ? x : x + cw[i] - 6, y + rh / 2 + fs * 0.36, cw[i] - 14, fs, i === 0 || gold ? 700 : 600, gold ? CARD_C.warmTxt : col, i === 0 ? "left" : "right"); x += cw[i]; });
    g.fillStyle = CARD_C.line; g.fillRect(P, y + rh - 1, W, 2);
  });
  c.y += hh + rows.length * rh + 22;
}
/* 글머리 목록 박스 (정책 카드의 '추가 조건' 등) */
function cBullets(c, title, items, opt) {
  opt = opt || {}; var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, fs = opt.fs || 23, lh = fs + 11;
  var lines = [];
  items.forEach(function (t) { var n = cWrapCount(g, t, W - 90, fs, 500); lines.push({ t: t, n: n }); });
  var h = (title ? 50 : 20) + lines.reduce(function (a, l) { return a + l.n * lh + 8; }, 0) + 10;
  cBox(g, P, c.y, W, h, 16);
  var y = c.y + (title ? 44 : 14);
  if (title) cText(g, title, P + 26, y, fs, 800, CARD_C.warmTxt);
  y += title ? 18 : 10;
  lines.forEach(function (l) { cText(g, "•", P + 28, y + fs, fs, 800, CARD_C.gold); cWrap(g, l.t, P + 56, y + fs, W - 90, fs, 500, CARD_C.txt2, lh, l.n); y += l.n * lh + 8; });
  c.y += h + 22;
}
function cWrapCount(g, s, maxW, size, weight) { return cWrapLines(g, s, maxW, size, weight).length; }
/* ---------- 한눈에 보는 판 도구 (v8.9) ---------- */
/* 가로 막대 + 기준선(점선) + 오른쪽 큰 값 */
function cBarH(c, label, sub, pct, ref, refLabel, valTxt) {
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, y = c.y, v = Math.round(pct * 1000) / 10;
  cText(g, label, P, y + 34, 28, 800, CARD_C.txt); cText(g, sub, P + cW(g, label, 28, 800) + 12, y + 34, 23, 500, CARD_C.sub);
  ulText(g, valTxt || (v.toFixed(1) + "%"), P + W, y + 42, 56, 800, CARD_C.txt, "right");
  var ty = y + 58, th = 30;
  g.fillStyle = CARD_C.soft; g.fillRect(P, ty, W, th); g.fillStyle = CARD_C.gold; g.fillRect(P, ty, Math.max(8, W * Math.min(1, pct)), th);
  if (ref != null) { var rx = P + W * ref; g.save(); g.setLineDash([6, 6]); g.strokeStyle = "#444"; g.lineWidth = 3; g.beginPath(); g.moveTo(rx, ty - 8); g.lineTo(rx, ty + th + 8); g.stroke(); g.restore(); cText(g, refLabel || "", rx + 10, ty + th / 2 + 8, 22, 600, "#2b3038"); }
  c.y = ty + th + 34;
}
/* 작은 가로 막대 (한 줄: 라벨 · 부가 · 막대 · 값) — 분포 같은 여러 줄용 */
function cBarHS(c, label, sub, pct, valTxt) {
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, y = c.y, lw = 300;
  cText(g, cFit(g, label, lw - 16, 25, 700), P, y + 32, 25, 700, CARD_C.txt); cText(g, sub, P, y + 60, 21, 500, CARD_C.sub);
  var bx = P + lw, bw = W - lw - 130;
  g.fillStyle = CARD_C.box; g.fillRect(bx, y + 16, bw, 34); g.fillStyle = pct >= 0.999 ? CARD_C.gold : "#c9cdd4"; g.fillRect(bx, y + 16, Math.max(6, bw * Math.min(1, pct)), 34);
  ulText(g, valTxt, P + W, y + 46, 36, 800, CARD_C.txt, "right");
  c.y = y + 74;
}
/* 읽는 법 상자 (회색) — 제목 줄 + 본문 */
function cHow(c, title, text) {
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, n = cWrapCount(g, text, W - 56, 22, 500), h = 44 + n * 31 + 22;
  if (c.y + h > CARD.H - 96) { n = Math.max(1, Math.floor((CARD.H - 96 - c.y - 66) / 31)); h = 44 + n * 31 + 22; if (n < 1) return; }
  cRound(g, P, c.y, W, h, 14, CARD_C.box); cText(g, title, P + 28, c.y + 38, 24, 800, CARD_C.txt);
  cWrap(g, text, P + 28, c.y + 70, W - 56, 22, 500, CARD_C.txt2, 31, n);
  c.y += h + 18;
}
/* 저울형 비교: 왼쪽 큰 숫자(초록) · 가운데 비율 막대(가운데 점선) · 오른쪽 큰 숫자(빨강) — 칸 채우기 대신 (v9.1) */
function cCompare2(c, a, b) {
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, y = c.y, tot = Math.max(1, a.v + b.v), p = a.v + b.v ? a.v / tot : 0.5;
  cText(g, String(a.v), P, y + 84, 96, 800, CARD_C.up); cText(g, a.l, P, y + 118, 22, 700, CARD_C.up); cText(g, a.s, P, y + 148, 21, 500, CARD_C.sub);
  cText(g, String(b.v), P + W, y + 84, 96, 800, CARD_C.down, "right"); cText(g, b.l, P + W, y + 118, 22, 700, CARD_C.down, "right"); cText(g, b.s, P + W, y + 148, 21, 500, CARD_C.sub, "right");
  var lw = Math.max(cW(g, String(a.v), 96, 800), cW(g, a.l, 22, 700), cW(g, a.s, 19, 500)), rw = Math.max(cW(g, String(b.v), 96, 800), cW(g, b.l, 22, 700), cW(g, b.s, 19, 500));
  var bx = P + lw + 30, bw = W - lw - rw - 60, by = y + 60;
  if (bw > 120) { cRound(g, bx, by, bw, 22, 11, CARD_C.down); cRound(g, bx, by, Math.max(0, bw * p), 22, 11, CARD_C.up); g.save(); g.setLineDash([6, 6]); g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 3; g.beginPath(); g.moveTo(bx + bw / 2, by - 10); g.lineTo(bx + bw / 2, by + 32); g.stroke(); g.restore(); cText(g, Math.round(p * 100) + " : " + Math.round((1 - p) * 100), bx + bw / 2, by + 62, 20, 600, CARD_C.sub, "center"); }
  c.y = y + 170;
}
/* 두 줄 목록 (좌/우) — 왼쪽 색 띠 + 이름 + 회색 부가 (v9.1) */
function cTwoLists(c, L, R) {
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, gap = 24, cw = (W - gap) / 2, y0 = c.y, maxY = c.y;
  [[L, P, CARD_C.up], [R, P + cw + gap, CARD_C.down]].forEach(function (k) {
    var lst = k[0], x = k[1], y = y0, col = k[2];
    cText(g, lst.title, x, y + 22, 21, 800, col); y += 34;
    if (lst.head) { cText(g, cFit(g, lst.head, cw, 16, 500), x, y + 14, 16, 500, CARD_C.sub); y += 24; }
    if (!lst.items.length) { cText(g, "해당 없음", x + 14, y + 26, 20, 500, CARD_C.sub); y += 40; }
    lst.items.forEach(function (it) { cRound(g, x, y + 6, 5, 50, 2, col); cText(g, cFit(g, it[0], cw - 20, 26, 700), x + 16, y + 28, 26, 700, CARD_C.txt); cText(g, cFit(g, it[1] + " · " + it[2], cw - 20, 20, 500), x + 16, y + 55, 20, 500, CARD_C.sub); y += 66; });
    if (y > maxY) maxY = y;
  });
  c.y = maxY + 10;
}
/* 남은 공간에 n줄이 들어가도록 행 높이 계산 (note=true면 하단 안내 한 줄 자리 확보) */
function cH(c, n, max, note, extra) { return Math.max(50, Math.min(Math.round(max * 1.12), Math.floor((CARD.H - (note ? 172 : 100) - c.y - (extra || 0)) / Math.max(1, n)))); }
function cNote(c, s) { var g = c.g, P = CARD.PAD; c.hasNote = true; var F = ulFit(g, [cPlain(s)], CARD.W - P * 2, 66, 23, 20, 500, 1.36), y = CARD.H - 98 - (F.lines.length - 1) * F.lh; F.lines.forEach(function (l, i) { cText(g, l, P, y + i * F.lh, F.size, 500, CARD_C.sub); }); }
function cPara(c, s) { var g = c.g, P = CARD.PAD, W = CARD.W - P * 2; var y1 = cWrap(g, s, P + 28, c.y + 44, W - 56, 25, 500, CARD_C.txt2, 36, 3); cBox(g, P, c.y + 6, W, y1 - c.y + 4, 16); cWrap(g, s, P + 28, c.y + 44, W - 56, 25, 500, CARD_C.txt2, 36, 3); c.y = y1 + 26; }
function cLabel(c, s, color) { cText(c.g, s, CARD.PAD + 4, c.y + 28, 24, 800, color && color !== CARD_C.txt2 && color !== CARD_C.gold ? color : CARD_C.navy); c.y += 40; }
function cBar(c, pct, h) {   // 금색 진행 막대
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2; h = h || 16;
  cRound(g, P, c.y, W, h, 8, CARD_C.soft);
  var lg = g.createLinearGradient(P, 0, P + W, 0); lg.addColorStop(0, CARD_C.gold2); lg.addColorStop(1, CARD_C.gold2);
  cRound(g, P, c.y, Math.max(h, W * Math.max(0, Math.min(1, pct))), h, 8, lg);
  c.y += h;
}

/* ---------- 빈 공간 채우기 ----------
   카드마다 결과값(종목 수·제목 길이)이 달라 아래쪽이 비는 날이 있다.
   다 그린 뒤 남은 높이를 재서 ① 그 카드의 '읽는 법' 해설 박스 → ② 그래도 남으면 우상향 산 일러스트 순으로 채운다. */
var CARD_TIP = {
  "1_시장온도": ["오른 종목 비율을 보는 이유", "지수는 큰 회사 몇 개가 끌어올릴 수 있어요. 오른 종목 비율은 시장 전체가 같이 움직였는지를 보여줘요. 지수는 올랐는데 비율이 낮다면, 일부 대형주만 오른 날이에요."],
  "2_테마흐름": ["업종 흐름 읽는 법", "막대는 업종 평균 등락이에요. 업종 1등이 크게 올랐는데 평균이 낮다면, 업종 전체가 아니라 그 종목만의 이슈일 가능성이 커요."],
  "2_전체시세": ["코인 시세 읽는 법", "코인은 24시간 거래돼서 '하루 등락'은 매일 같은 시각을 기준으로 잘라 계산해요. 주식보다 하루 변동이 훨씬 큰 편이라, 하루 숫자보다 한 달 흐름을 같이 보는 게 좋아요."],
  "3_급등급락": ["급등·급락을 볼 때", "먼저 이유를 나눠 보세요. 실적·계약 같은 회사 뉴스인지, 시장 전체 분위기인지. 뒤따라 사기 전에는 '이미 얼마나 올랐나'부터 확인하는 습관이 가장 큰 방패예요."],
  "4_인기종목": ["'평소의 몇 배'란", "최근 거래대금을 지난 한 달 평균과 비교한 값이에요. 2배가 넘으면 평소보다 관심이 확 몰렸다는 뜻이고, 그만큼 가격도 크게 흔들리기 쉬워요."],
  "5_오늘의숫자": ["52주 최고가 대비란", "지난 1년 중 가장 비쌌던 가격과 비교해 지금 얼마나 내려와 있는지예요. 많이 내려왔다는 건 '싸졌다'는 사실일 뿐, 바닥이라는 뜻은 아니에요."],
  "6_심리온도": ["이 온도계 쓰는 법", "'공포일 때 사고 탐욕일 때 조심하라'는 말이 있지만, 온도는 며칠씩 극단에 머물기도 해요. 매매 신호보다 지금 내 감정을 점검하는 거울로 쓰세요."],
  "7_1년전100만원": ["같은 1년, 다른 결과", "같은 기간에도 자산마다 결과가 크게 갈렸어요. 1년은 운이 크게 작용하는 짧은 기간이에요. 3년·5년으로 늘리면 순위가 또 바뀌어요."],
  "8_매달10만원": ["적립식의 핵심", "가격이 떨어진 달엔 같은 돈으로 더 많이 사게 돼요. 그래서 중간에 크게 떨어졌다가 회복한 자산일수록 적립식 결과가 좋아지는 경우가 많아요."],
  "1_미국증시": ["한국 투자자가 같이 볼 것", "미국 주식은 주가와 환율이 함께 수익률을 정해요. S&P500이 올라도 달러/원이 내리면 원화로 계산한 수익은 줄어들어요."],
  "2_MDD": ["MDD(최대 낙폭)란", "가장 높았던 때보다 지금 얼마나 내려와 있는지예요. '○위/○회'는 지난 10년간 10% 넘게 빠졌던 구간 중 지금이 몇 번째로 깊은지를 뜻해요."],
  "3_자산배분": ["왜 나눠 담을까", "주식·채권·금은 서로 다른 이유로 오르내려요. 한쪽이 빠질 때 다른 쪽이 버텨주면 계좌 전체의 흔들림이 줄어, 끝까지 버티기 쉬워져요."],
  "4_구성비교": ["낙폭을 같이 보는 이유", "수익률이 높아도 중간에 -30%를 견디지 못하면 그 수익은 내 것이 되지 않아요. 괄호 속 최대 낙폭을 함께 보세요."],
  "5_과거사례": ["과거 사례 보는 법", "비슷한 상황이라도 결과는 매번 조금씩 달랐어요. 정답을 찾기보다 '그때 무엇이 버텨줬나'를 확인하는 용도예요."],
  "mind": ["4글자 읽는 법", "P 지키기 · G 불리기  /  D 숫자 · S 이야기  /  C 침착 · R 민감  /  L 장기 · T 타이밍. 정답 유형은 없어요. 내 성향의 약점을 아는 게 핵심이에요."]
};
function cFill(c, tip) {
  var g = c.g, P = CARD.PAD, W = CARD.W - P * 2, bottom = CARD.H - (c.hasNote ? 172 : 104), top = c.y + 6;
  function nLines(txt) { return cWrapLines(g, txt, W - 56, 23, 500).length; }
  if (tip && bottom - top >= 110) {
    var sent = tip[1].match(/[^.!?]+[.!?]?\s*/g) || [tip[1]], pick = null;
    for (var k = sent.length; k >= 1 && !pick; k--) {
      var txt = sent.slice(0, k).join("").trim(), L = nLines(txt), bh = 74 + L * 33;
      if (bh <= bottom - top) pick = { txt: txt, L: L, bh: bh };
    }
    if (pick) {
      var by = top;   // 본문 바로 아래에 붙이고, 남는 공간은 아래 장식으로
      cBox(g, P, by, W, pick.bh, 16);
      cText(g, tip[0], P + 28, by + 42, 24, 800, CARD_C.txt);
      cWrap(g, pick.txt, P + 28, by + 80, W - 56, 23, 500, CARD_C.txt2, 33, pick.L);
      top = by + pick.bh + 18;
    }
  }
  // v8.5: 빈 공간 장식(막대+곡선)은 산만해서 뺐다 — 남는 공간은 비워 둔다
}
/* 우상향 막대 + 금색 곡선 (TrackApt 카드 아래쪽 장식과 같은 느낌) */
function cArt(g, x, y, w, h) {
  g.save();
  var base = y + h, n = 7, bw = w * 0.07, gapx = (w * 0.6 - bw * n) / (n - 1), hs = [0.12, 0.2, 0.16, 0.3, 0.26, 0.42, 0.5];
  for (var i = 0; i < n; i++) { var bh = h * hs[i] * 0.9; cRound(g, x + i * (bw + gapx), base - bh, bw, bh, 4, "rgba(31,42,68,0.07)"); }
  g.strokeStyle = CARD_C.gold; g.lineWidth = 4; g.lineCap = "round";
  g.beginPath(); g.moveTo(x + w * 0.55, base - h * 0.1); g.bezierCurveTo(x + w * 0.75, base - h * 0.12, x + w * 0.85, base - h * 0.55, x + w, base - h * 0.82); g.stroke();
  g.restore();
}
/* ---------- 긴 기간 데이터 (1년 전·적립식 카드용) ---------- */
/* 1년 전 100만원 / 매달 10만원 카드에 쓰는 종목 — 사람들이 실제로 많이 사는 대표 ETF 위주 + 대표 종목 둘 + 비트코인 (v8.5) */
var CARD_SETS = {
  all: ["SPY", "QQQ", "SCHD", "TLT", "GLD", "360750.KS", "133690.KS", "069500.KS", "005930.KS", "BTC-USD"],
  kr: ["069500.KS", "360750.KS", "133690.KS", "132030.KS", "005930.KS", "000660.KS", "005380.KS", "035420.KS", "207940.KS", "373220.KS"],
  us: ["SPY", "QQQ", "SCHD", "TLT", "GLD", "JEPI", "NVDA", "AAPL", "MSFT", "TSLA"],
  coin: ["BTC-USD", "ETH-USD", "XRP-USD", "SOL-USD", "BNB-USD", "DOGE-USD", "ADA-USD", "TRX-USD", "LINK-USD", "AVAX-USD"]
};
var CARD_HIST = {};
function cardsPrefetch(market) {
  var list = (CARD_SETS[market] || CARD_SETS.all).concat(["KRW=X"]);
  if (typeof getChartData !== "function") return Promise.resolve();
  return Promise.all(list.map(function (sym) {
    if (CARD_HIST[sym]) return null;
    return getChartData(sym, "max").then(function (p) { CARD_HIST[sym] = (p && p.rows) || []; }).catch(function () { CARD_HIST[sym] = []; });
  }));
}
function cAt(rows, t) { var lo = 0, hi = rows.length - 1; if (hi < 0) return -1; while (lo < hi) { var m = (lo + hi) >> 1; if (rows[m].t < t) lo = m + 1; else hi = m; } return lo; }
/* 원화 환산: 달러 자산은 그날 환율을 곱한다 (환율 데이터가 없으면 1 = 환율 변동 제외) */
function cFx(sym, t) {
  if (/\.K[SQ]$/.test(sym)) return 1;
  var fx = CARD_HIST["KRW=X"]; if (!fx || !fx.length) return 1;
  var i = cAt(fx, t); if (i < 0) return 1; if (i > 0 && fx[i].t > t) i--; return fx[i].c || 1;
}
function cHasFx() { return !!(CARD_HIST["KRW=X"] && CARD_HIST["KRW=X"].length > 100); }
/* 1년 전에 100만원 */
function cYearAgo(market) {
  var out = [], now = Date.now();
  (CARD_SETS[market] || CARD_SETS.all).forEach(function (sym) {
    var r = CARD_HIST[sym]; if (!r || r.length < 200) return;
    var t0 = now - 365 * 86400000, i = cAt(r, t0); if (i < 0 || Math.abs(r[i].t - t0) > 10 * 86400000) return;
    var last = r[r.length - 1];
    var ret = (last.c * cFx(sym, last.t)) / (r[i].c * cFx(sym, r[i].t)) - 1;
    out.push({ sym: sym, name: cNm(sym), ret: ret, val: 1e6 * (1 + ret), px: cLast(sym) });
  });
  return out.sort(function (a, b) { return b.val - a.val; });
}
/* 매달 10만원씩 적립 — 10·7·5·3년 중 4개 이상 자산의 데이터가 있는 가장 긴 기간 */
function cDca(market) {
  var syms = CARD_SETS[market] || CARD_SETS.all, now = Date.now(), years = [10, 7, 5, 3];
  for (var k = 0; k < years.length; k++) {
    var Y = years[k], t0 = now - Y * 365.25 * 86400000, res = [];
    syms.forEach(function (sym) {
      var r = CARD_HIST[sym]; if (!r || !r.length || r[0].t > t0 + 20 * 86400000) return;
      var d = new Date(t0), units = 0, n = 0;
      for (var m = 0; m < Y * 12; m++) {
        var ms = new Date(d.getFullYear(), d.getMonth() + 1 + m, 1).getTime(); if (ms > now) break;
        var i = cAt(r, ms); if (i < 0 || r[i].t < ms) continue;
        units += 100000 / (r[i].c * cFx(sym, r[i].t)); n++;
      }
      var last = r[r.length - 1];
      if (n) res.push({ sym: sym, name: cNm(sym), n: n, principal: n * 100000, val: units * last.c * cFx(sym, last.t) });
    });
    if (res.length >= 4) return { years: Y, rows: res.sort(function (a, b) { return b.val - a.val; }) };
  }
  return null;
}
/* 시장 심리 온도 (자체 계산, 0~100) — 오른 종목 비율·20일선 위 비율·신고가 대 세일 비율·VIX */
function cMood(R) {
  var parts = [], nums = R.numbers || [];
  var sale = parseInt(nums[0] && nums[0].v, 10) || 0, ath = parseInt(nums[1] && nums[1].v, 10) || 0;
  parts.push({ k: "오른 종목 비율", s: R.temp.upPct, txt: Math.round(R.temp.upPct * 100) + "%" });
  parts.push({ k: "20일 평균선 위 종목", s: R.temp.abovePct, txt: Math.round(R.temp.abovePct * 100) + "%" });
  var hs = (ath + sale) ? ath / (ath + sale) : 0.5;
  parts.push({ k: "신고가 근처 : 세일 중", s: Math.min(1, hs * 2), txt: ath + " : " + sale });
  var vix = nums.filter(function (n) { return n.sym === "^VIX"; })[0];
  if (vix) { var vv = parseFloat(vix.v); parts.push({ k: "VIX 공포지수", s: Math.max(0, Math.min(1, (35 - vv) / 23)), txt: vv.toFixed(1) }); }
  var score = Math.round(parts.reduce(function (a, p) { return a + p.s; }, 0) / parts.length * 100);
  var word = score < 25 ? "극도의 공포" : score < 45 ? "공포" : score <= 55 ? "중립" : score <= 75 ? "탐욕" : "극도의 탐욕";
  return { score: score, word: word, parts: parts };
}
function cGauge(c, score, word) {
  var g = c.g, cx = CARD.W / 2, cy = c.y + 250, r = 250, cols = ["#2f6fd6", "#8fa9c9", "#b9b3a8", CARD_C.gold, CARD_C.up];
  g.lineWidth = 44; g.lineCap = "butt";
  for (var i = 0; i < 5; i++) {
    g.beginPath(); g.strokeStyle = cols[i]; g.globalAlpha = 0.85;
    g.arc(cx, cy, r, Math.PI + Math.PI * i / 5 + 0.012, Math.PI + Math.PI * (i + 1) / 5 - 0.012); g.stroke();
  }
  g.globalAlpha = 1;
  var a = Math.PI + Math.PI * Math.max(0, Math.min(100, score)) / 100;
  g.strokeStyle = CARD_C.navy; g.lineWidth = 8; g.lineCap = "round";
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (r - 64), cy + Math.sin(a) * (r - 64)); g.stroke();
  g.beginPath(); g.arc(cx, cy, 16, 0, Math.PI * 2); g.fillStyle = CARD_C.gold; g.fill();
  cText(g, "공포", cx - r, cy + 50, 24, 600, CARD_C.sub, "center"); cText(g, "탐욕", cx + r, cy + 50, 24, 600, CARD_C.sub, "center");
  cText(g, String(score), cx, cy + 112, 84, 800, CARD_C.navy, "center");
  cText(g, "/ 100", cx + cW(g, String(score), 84, 800) / 2 + 12, cy + 112, 26, 600, CARD_C.sub);
  c.y = cy + 136;
}

/* ---------- 오늘의 브리핑 카드 (8장) ---------- */
function cardsBrief() {
  var R = briefState.result; if (!R || R.marketWideOff) return [];
  var M = R.market || "all", MN = M !== "all" ? R.mktName + " " : "";
  var out = [], T = 9, date = cDate(M === "kr" ? R.asOfKr : (R.asOfUs || R.asOf)), L = R.label, P = CARD.PAD;
  var TG = function (s) { return s + (MN ? " · " + MN.trim() : "") + " · " + date; };
  // 1. 표지 — 시장 온도
  var c = cNew(), t = R.temp;
  cHero(c, TG("DAILY BRIEF"), L + " " + MN + "시장은", t.word, CARD_C.gold, "오른 종목 " + Math.round(t.upPct * 100) + "%  ·  " + t.up + " / " + t.total + "개", 1, T);
  cBar(c, t.upPct); c.y += 30;
  var ir = R.indexRow.slice(0, M === "coin" ? 9 : 6), ih = cH(c, ir.length, 72, false, 100);
  ir.forEach(function (x) { cRow(c, x.name, cPct(x.ret), cCol(x.ret), { h: ih, price: cPrice(x.sym, x.last) }); });
  cPara(c, t.desc);
  cFoot(c, null, "1_시장온도"); out.push({ name: "1_시장온도", cv: c.cv });
  // 1-2. 시장 체력 — 20·50·200일선 위 비율을 기준선 있는 가로 막대로 (v8.9, 한눈에 보는 판)
  c = cNew();
  var hp = Math.round(t.abovePct * 1000) / 10, find = t.n200 && t.above200Pct != null ? (t.abovePct < 0.4 && t.above200Pct >= 0.5 ? "장기 추세는 살아 있는데 [[단기는 눌렸어요]]" : t.abovePct >= 0.5 && t.above200Pct < 0.4 ? "단기 반등은 넓지만 [[장기 추세는 아직 아래]]" : t.abovePct >= 0.6 && t.above200Pct >= 0.6 ? "단기·장기 추세 모두 [[절반을 넘어요]]" : "20일선 위 종목 [[" + hp + "%]] — " + (t.abovePct >= 0.5 ? "절반 이상" : "절반 미만")) : "20일선 위 종목 [[" + hp + "%]] — " + (t.abovePct >= 0.5 ? "절반 이상" : "절반에 못 미쳐요");
  cHead(c, TG("시장 체력"), find, "'추세 위' = 주가가 20·50·200일 이동평균선 위 · " + t.total + "개 집계 · 50% 선은 비교선이지 매수·매도 기준이 아니에요", 2, T);
  cBarH(c, "20일선 위", "단기 추세", t.abovePct, 0.5, "절반 50%");
  if (t.n50) cBarH(c, "50일선 위", "중기 추세", t.above50Pct, 0.5, "절반 50%");
  if (t.n200) cBarH(c, "200일선 위", "장기 추세", t.above200Pct, 0.5, "절반 50%"); else cSummary(c, "200일선은 1년치 데이터가 쌓인 뒤 표시돼요");
  cHow(c, "읽는 법", "20·50·200일 평균 가격보다 위에 있는 종목의 비율이에요. 지수는 올랐는데 비율이 낮으면 몇 개 큰 종목이 끌어올린 날이고, 비율이 높으면 넓게 오른 날이에요. 막대는 시장 참여 정도일 뿐 신호가 아니에요.");
  var ir2 = R.indexRow.slice(0, 4); if (ir2.length && c.y + ir2.length * 56 < CARD.H - 100) { cLabel(c, "같은 날 지수"); ir2.forEach(function (x) { cRow(c, x.name, cPct(x.ret), cCol(x.ret), { h: 56, price: cPrice(x.sym, x.last) }); }); }
  cFoot(c, null); out.push({ name: "2_시장체력", cv: c.cv });
  // 2. 테마 — 업종 평균 + 그 업종 1등 종목과 주가 (코인처럼 업종이 2개 미만이면 전체 시세표)
  c = cNew(); var th = R.themes, top = th[0], bot = th[th.length - 1];
  if (th.length < 2) {
    var all = R.movers.up.concat(R.movers.down.slice().reverse()).slice(0, 10);
    cHead(c, TG("PRICE"), MN + "전체 " + L + " 등락", "종목 · 지금 가격 · " + L + " 등락", 3, T);
    var ah = cH(c, all.length, 84);
    all.forEach(function (s, i) { cRow(c, briefName(s), cPct(s.ret), cCol(s.ret), { rank: i + 1, h: ah, price: cPrice(s.sym, s.last) }); });
    cFoot(c, null, "2_전체시세"); out.push({ name: "2_전체시세", cv: c.cv });
  } else {
    cHead(c, TG("MONEY FLOW"), "[[" + top.name + "]] 강세, " + bot.name + " 약세", "업종 평균 등락 · 업종 안에서 가장 많이 오른 종목과 주가", 3, T);
    var mx = Math.max.apply(null, th.map(function (x) { return Math.abs(x.ret); })) || 0.01;
    var th10 = th.slice(0, 12), hh = cH(c, th10.length, 84);
    th10.forEach(function (x) { var b = x.best; cRow(c, x.name, cPct(x.ret), cCol(x.ret), { bar: x.ret / mx, h: hh, noLine: true, priceSize: 22, price: b ? briefName(b) + " " + cPrice(b.sym, b.last) + " " + cPct(b.ret) : "" }); });
    cFoot(c, null, "2_테마흐름"); out.push({ name: "2_테마흐름", cv: c.cv });
  }
  // 3. 급등·급락
  c = cNew(); var up = R.movers.up.slice(0, 7), dn = R.movers.down.slice(0, 7);
  if (!up[0] && !dn[0]) return out;
  cHead(c, TG("TOP MOVERS"), up[0] ? "1위 [[" + briefName(up[0]) + " " + cPct(up[0].ret) + "]]" : "오른 종목이 없어요",
    dn[0] ? "가장 많이 내린 종목은 " + briefName(dn[0]) + " " + cPct(dn[0].ret) : "내린 종목이 없어요", 4, T);
  var mh = cH(c, up.length + dn.length, 72, false, 100);
  if (up.length) cLabel(c, "▲ 급등", CARD_C.up);
  up.forEach(function (s, i) { cRow(c, briefName(s), cPct(s.ret), CARD_C.up, { rank: i + 1, h: mh, price: cPrice(s.sym, s.last) }); });
  if (dn.length) { c.y += 14; cLabel(c, "▼ 급락", CARD_C.down); }
  dn.forEach(function (s, i) { cRow(c, briefName(s), cPct(s.ret), CARD_C.down, { rank: i + 1, h: mh, price: cPrice(s.sym, s.last) }); });
  cFoot(c, null, "3_급등급락"); out.push({ name: "3_급등급락", cv: c.cv });
  // 4. 인기 종목
  c = cNew(); var pop = R.popular.filter(function (s) { return !/^\^|=X$/.test(s.sym); }).slice(0, 10);
  var hot = pop.filter(function (s) { return s.amtX != null && s.amtX >= 1.5; }).sort(function (a, b) { return b.amtX - a.amtX; });
  cHead(c, TG("HOT"), hot.length ? "[[" + briefName(hot[0]) + "]]에 돈이 몰렸어요" : "많이 찾는 종목의 " + L, "주가 · 등락 (작은 글씨: 거래대금이 평소의 몇 배인지)", 5, T);
  var ph = cH(c, pop.length, 84);
  pop.forEach(function (s, i) { cRow(c, briefName(s), cPct(s.ret), cCol(s.ret), { rank: i + 1, h: ph, price: cPrice(s.sym, s.last), mid: s.amtX != null ? s.amtX.toFixed(1) + "배" : "" }); });
  cFoot(c, R.popSrc === "ranked" ? "앱 조회 순위 · 투자 조언 아님" : "거래대금 기준 · 투자 조언 아님", "4_인기종목"); out.push({ name: "4_인기종목", cv: c.cv });
  // 5. 숫자 + 세일 폭 큰 종목
  c = cNew(); var nums = R.numbers.slice(0, 4), sale = (nums[0].list || []).filter(function (s) { return !/^\^|=X$/.test(s.sym); });
  // 5. 세일 중인 종목 — 상세 1쪽: 가장 많이 할인된 10개 (고점比 막대 · 가격 · 오늘 · 20일선)
  var saleN = sale.length, s10 = sale.slice(0, 10);
  cHead(c, TG("NUMBERS · 세일"), "세일 중인 종목 [[" + saleN + "개]]", (nums[0].n ? cPlain(String(nums[0].n)).replace(/\s*중$/, "") + " 가운데 " : "") + "52주 최고가보다 20% 넘게 싼 종목 · 막대는 고점 대비 거리 · 회색은 지금 가격 · 오늘 등락 · 20일선", 6, T);
  if (s10.length) {
    var mxS = Math.max.apply(null, s10.map(function (x) { return Math.abs(x.vsHi); })) || 0.5, sh = cH(c, s10.length, 76, true);
    s10.forEach(function (x, i) { cRow(c, briefName(x), cPct(x.vsHi, 0), CARD_C.down, { rank: i + 1, h: sh, bar: x.vsHi / mxS, price: cPrice(x.sym, x.last), mid: L + " " + cPct(x.ret1 != null ? x.ret1 : x.ret) + " · " + (x.above20 ? "20일선 위" : "20일선 아래"), noLine: true }); });
  } else cSummary(c, "52주 고점 대비 -20% 아래인 종목이 없어요");
  cNote(c, "싸졌다는 건 사실이지만 더 안 내린다는 뜻은 아니에요. 20일선 위로 올라선 종목은 '내림세가 멈췄나'의 첫 신호예요.");
  cFoot(c, null); out.push({ name: "5_세일중", cv: c.cv });
  // 5-2. 고점과의 거리 분포 — 상세 2쪽: 전체 종목이 고점에서 얼마나 떨어져 있나 (구간별 개수 막대) + 추세·심리 타일
  c = cNew(); var allS = (nums[0].list || []).concat(nums[1].list || [], (nums[2].list || []), (nums[2].list2 || []));
  var seen = {}, uni = []; allS.forEach(function (x) { if (!seen[x.sym] && x.vsHi != null && !/^\^|=X$/.test(x.sym)) { seen[x.sym] = 1; uni.push(x); } });
  var bins = [["고점 근처 (0~-5%)", 0, -0.05], ["-5 ~ -10%", -0.05, -0.1], ["-10 ~ -20%", -0.1, -0.2], ["-20 ~ -30%", -0.2, -0.3], ["-30 ~ -50%", -0.3, -0.5], ["-50% 아래", -0.5, -1]];
  var cnt = bins.map(function (b) { return uni.filter(function (x) { return x.vsHi <= b[1] + 1e-9 && x.vsHi > b[2]; }).length; }), mxC = Math.max.apply(null, cnt) || 1;
  var med = uni.slice().sort(function (a, b) { return a.vsHi - b.vsHi; })[Math.floor(uni.length / 2)];
  cHead(c, TG("NUMBERS · 분포"), "종목 절반이 고점 대비 [[" + (med ? cPct(med.vsHi, 0) : "-") + "]] 아래", uni.length + "개 종목이 52주 최고가에서 얼마나 떨어져 있나 — 구간별 개수 · 중앙값 " + (med ? cPct(med.vsHi, 0) : "-"), 7, T);
  bins.forEach(function (b, i) { cBarHS(c, b[0], Math.round(cnt[i] / Math.max(1, uni.length) * 100) + "% of " + uni.length, cnt[i] / mxC, cnt[i] + "개"); });
  c.y += 12; cTiles(c, [{ v: nums[2].v, l: "20일 평균선 위 종목 비율" }, { v: nums[3] ? nums[3].v : "-", l: nums[3] ? nums[3].l : "VIX 공포지수" }]);
  cHow(c, "읽는 법", "왼쪽 구간일수록 고점 가까이, 오른쪽일수록 깊게 빠진 종목이에요. 오른쪽이 두꺼우면 시장이 넓게 눌려 있고, 왼쪽이 두꺼우면 넓게 강한 구간이에요. 매수·매도 기준이 아니에요.");
  cFoot(c, null); out.push({ name: "5_고점거리분포", cv: c.cv });
  // 6. 신고가·신저가 (1년치가 있을 때) / 없으면 숫자 뒤의 종목
  c = cNew();
  if (t.n200) {
    var nh = t.newHigh.length, nl = t.newLow.length, tot2 = Math.max(1, nh + nl);
    var f2 = nh === 0 && nl === 0 ? "오늘 52주 신고가·신저가 종목이 [[없어요]]" : nh >= nl ? "신고가 종목이 신저가보다 [[" + (nl ? (nh / nl).toFixed(1) + "배 많아요" : nh + "개 많아요") + "]]" : "신저가 종목이 신고가보다 [[" + (nh ? (nl / nh).toFixed(1) + "배 많아요" : nl + "개 많아요") + "]]";
    cHead(c, TG("신고가·신저가"), f2, "52주 종가 기준 신고가 " + nh + " · 신저가 " + nl + " · 근접(3% 이내) " + t.nearHigh.length + " / " + t.nearLow.length, 8, T);
    cCompare2(c, { l: "▲ 52주 종가 신고가", v: nh, s: "신고가 근접(3% 이내) " + t.nearHigh.length }, { l: "▼ 52주 종가 신저가", v: nl, s: "신저가 근접(3% 이내) " + t.nearLow.length });
    cTwoLists(c, { title: "▲ " + (nh ? "신고가" : "신고가 근접") + " 주요 5 · 거래대금 순", head: "종목 · 오늘 종가 / 1년 최고 · 거래대금", items: (nh ? t.newHigh : t.nearHigh).slice(0, 5).map(function (s) { return [briefName(s), cPrice(s.sym, s.last) + " / " + cPrice(s.sym, s.hi250), briefAmtTxt(s)]; }) },
      { title: "▼ " + (nl ? "신저가" : "신저가 근접") + " 주요 5 · 거래대금 순", head: "종목 · 오늘 종가 / 1년 최저 · 거래대금", items: (nl ? t.newLow : t.nearLow).slice(0, 5).map(function (s) { return [briefName(s), cPrice(s.sym, s.last) + " / " + cPrice(s.sym, s.lo250), briefAmtTxt(s)]; }) });
    cHow(c, "읽는 법", "오늘 종가가 지난 1년 종가 중 최고/최저면 신고가/신저가예요. 신고가가 많다고 비싸다가 아니고, 신저가가 많다고 싸다가 아니에요 — 어느 쪽이 넓게 늘어나는지를 봐요.");
    cFoot(c, null); out.push({ name: "6_신고가신저가", cv: c.cv });
  } else {
    var ath = (nums[1].list || []).slice(0, 4), abv = (nums[2].list || []).slice().sort(function (a, b) { return (b.amt || 0) - (a.amt || 0); }).slice(0, 4), sale4 = sale.slice(0, 4);
    cHead(c, TG("NUMBERS · 종목"), "숫자 뒤의 [[종목]]", "세일 중 " + nums[0].v + " · 신고가 근처 " + nums[1].v + " · 20일선 위 " + nums[2].v + " — 각각 대표 종목", 8, T);
    var groups = [["🏷️ 세일 중 — 52주 최고 대비 가장 많이 내린 순", sale4, function (x) { return cPct(x.vsHi, 0); }, CARD_C.down], ["🏔️ 신고가 근처 — 52주 최고 대비", ath, function (x) { return cPct(x.vsHi, 1); }, CARD_C.up], ["📈 20일선 위 — 거래대금 큰 순 · 20일 평균 대비", abv, function (x) { return cPct(x.vsMa20, 1); }, CARD_C.navy]];
    var nRows = groups.reduce(function (a, g) { return a + g[1].length; }, 0), gh = Math.max(50, Math.min(62, Math.floor((CARD.H - 150 - c.y - groups.length * 48) / Math.max(1, nRows))));
    groups.forEach(function (gr) { cLabel(c, gr[0], gr[3]); if (!gr[1].length) { cSummary(c, "해당 종목 없음"); return; } gr[1].forEach(function (x) { cRow(c, briefName(x), gr[2](x), gr[3], { h: gh, price: cPrice(x.sym, x.last), mid: L + " " + cPct(x.ret1 != null ? x.ret1 : x.ret) }); }); c.y += 6; });
    cNote(c, "세일은 '더 안 내린다'는 뜻이 아니고, 신고가는 '비싸다'는 뜻이 아니에요.");
    cFoot(c, null); out.push({ name: "6_숫자뒤종목", cv: c.cv });
  }
  // 6. 시장 심리 온도계 (자체 계산)
  c = cNew(); var md = cMood(R);
  cHead(c, TG("MOOD"), MN + "시장 심리는 [[" + md.word + "]]", "0 = 극도의 공포, 100 = 극도의 탐욕 · 아래 " + md.parts.length + "가지 숫자로 계산", 9, T);
  cGauge(c, md.score, md.word);
  var gh = cH(c, md.parts.length, 70, true);
  md.parts.forEach(function (p) { cRow(c, p.k, p.txt, CARD_C.gold, { h: gh, mid: "온도 " + Math.round(p.s * 100) }); });
  cNote(c, "극단일수록 감정적으로 사고팔기 쉬운 때예요. 방향을 맞히는 지표는 아니에요.");
  cFoot(c, "StockMind 자체 계산 · CNN 공포탐욕지수 아님", "6_심리온도"); out.push({ name: "7_심리온도", cv: c.cv });
  // (v9.0) 1년 전 100만원 · 매달 10만원 카드는 매일 올리기엔 맞지 않아 세트에서 뺐다 → 연구노트 "적금처럼 샀다면" 덱에서 만든다
  return out;
}

/* ---------- 뉴스 브리핑 카드 (v8.5) — 머니투데이식: 번호 + 굵은 제목 + 두 줄 요약, 한 장에 5개 ----------
   출처: 네이버 뉴스 검색(공식 API). 증시 마감·미국 증시·환율·금리 + 그날 급등락 종목 기사를 모아 중복을 빼고 10개. */
var CARD_NEWS = { items: [], at: 0 };
function cardsNewsFetch(R) {
  if (typeof fetchNews !== "function") return Promise.resolve([]);
  var mk = (R && R.market) || "all";
  if (CARD_NEWS.mk === mk && Date.now() - CARD_NEWS.at < 20 * 60e3 && CARD_NEWS.items.length) return Promise.resolve(CARD_NEWS.items);
  // 시장별 기사 주제 (v9.3: 코인은 코인 기사만, 미국은 미국·금리·환율, 국내는 국내 위주)
  var QS = {
    coin: [{ type: "market", cat: "coin", size: 8 }, { type: "market", cat: "coin2", size: 6 }, { type: "market", cat: "fx", size: 2 }],
    us: [{ type: "market", cat: "world", size: 8 }, { type: "market", cat: "rate", size: 4 }, { type: "market", cat: "fx", size: 3 }],
    kr: [{ type: "market", cat: "main", size: 8 }, { type: "market", cat: "market", size: 5 }, { type: "market", cat: "fx", size: 3 }]
  };
  var qs = (QS[mk] || [{ type: "market", cat: "main", size: 6 }, { type: "market", cat: "world", size: 5 }, { type: "market", cat: "fx", size: 3 }, { type: "market", cat: "rate", size: 3 }]).map(function (q) { return Object.assign({}, q); });
  var mv = R ? R.movers.up.slice(0, 2).concat(R.movers.down.slice(0, 1)) : [];
  mv.forEach(function (s) { qs.push({ type: "stock", q: briefName(s), size: 2, sym: s.sym }); });
  return Promise.all(qs.map(function (q) { return fetchNews(q).then(function (items) { return (items || []).map(function (it) { it.cat = q.cat || "stock"; return it; }); }).catch(function () { return []; }); })).then(function (lists) {
    var out = [], seen = [];
    function key(t) { return String(t).replace(/\[.*?\]|\(.*?\)|[^가-힣A-Za-z0-9]/g, "").slice(0, 18); }
    function dup(t) { var k = key(t); return seen.some(function (x) { return x === k || (k.length > 8 && (x.indexOf(k.slice(0, 10)) >= 0 || k.indexOf(x.slice(0, 10)) >= 0)); }); }
    // 카테고리를 번갈아 뽑아 한쪽으로 쏠리지 않게
    var idx = lists.map(function () { return 0; }), guard = 0;
    while (out.length < 10 && guard++ < 60) {
      var added = false;
      lists.forEach(function (l, i) { while (idx[i] < l.length && out.length < 10) { var it = l[idx[i]++]; if (!it.title || dup(it.title) || /\[속보\]|\[포토\]|\[영상\]|\[사진\]/.test(it.title)) continue; seen.push(key(it.title)); out.push(it); added = true; break; } });
      if (!added) break;
    }
    CARD_NEWS = { items: out, at: Date.now(), mk: mk };
    return out;
  });
}
function cNewsClean(t) { return String(t).replace(/\s*\[[^\]]*\]\s*/g, " ").replace(/\s+/g, " ").trim(); }
/* v9.8 대표 기사 고르기: 기사 제목에 그날 데이터(급등락·업종·지수·거시)의 이름이 들어 있으면 점수 ↑, 시장 기사(main/world) 우대, 종목 기사·너무 짧은 제목은 ↓ */
function cNewsLead(items, R) {
  if (!items || items.length < 3) return null;
  var names = [];
  if (R) {
    (R.movers ? R.movers.up.slice(0, 5).concat(R.movers.down.slice(0, 5)) : []).forEach(function (x) { names.push({ n: briefName(x), f: briefName(x) + " " + cPct(x.ret1 != null ? x.ret1 : x.ret), w: 3 }); });
    (R.themes || []).forEach(function (t) { names.push({ n: t.name.split("·")[0], f: t.name + " " + cPct(t.ret), w: 2 }); });
    (R.indexRow || []).forEach(function (i) { names.push({ n: i.name, f: i.name + " " + cPct(i.ret), w: 2 }); });
    (R.hotVol || []).slice(0, 3).forEach(function (x) { names.push({ n: briefName(x), f: briefName(x) + " 거래대금 평소의 " + x.amtX.toFixed(1) + "배", w: 2 }); });
    // 거시 키워드 → 그날 숫자 (기사에 '금리'가 나오면 미국 장기채 등락을 붙인다)
    var rec = typeof briefState !== "undefined" && briefState.recent && briefState.recent.symbols;
    function mac(sym, label) { var d = rec && rec[sym]; var st = d && typeof briefStats === "function" ? briefStats(sym, d, "day") : null; return st ? label + " " + (sym === "KRW=X" ? Math.round(st.last).toLocaleString() + "원 (" + cPct(st.ret1) + ")" : sym === "^VIX" ? st.last.toFixed(1) + " (" + cPct(st.ret1) + ")" : cPct(st.ret1)) : ""; }
    [["금리", "TLT", "미국 장기채"], ["연준", "TLT", "미국 장기채"], ["FOMC", "TLT", "미국 장기채"], ["환율", "KRW=X", "원/달러"], ["달러", "KRW=X", "원/달러"], ["유가", "USO", "원유"], ["원유", "USO", "원유"], ["비트코인", "BTC-USD", "비트코인"], ["금값", "GLD", "금"], ["공포", "^VIX", "공포지수"], ["반도체", "", ""], ["관세", "", ""], ["실적", "", ""]].forEach(function (k) { names.push({ n: k[0], f: k[1] ? mac(k[1], k[2]) : "", w: 1.2 }); });
  }
  var best = null;
  items.forEach(function (it, i) {
    var t = cNewsClean(it.title), sc = (it.cat === "main" || it.cat === "world" ? 2 : it.cat === "stock" ? -1 : 1) - i * 0.15 + (it.desc ? 1 : 0) + (t.length >= 18 ? 0.5 : -1), facts = [];
    names.forEach(function (nm) { var key = String(nm.n).replace(/\s*\(.*?\)\s*/g, "").replace(/\s+/g, "").slice(0, 6); if (key.length >= 2 && t.replace(/\s+/g, "").indexOf(key) >= 0) { sc += nm.w; if (nm.f && facts.indexOf(nm.f) < 0) facts.push(nm.f); } });
    if (/\[속보\]|\[포토\]|\[영상\]|단독|\?$/.test(it.title)) sc -= 0.5;
    if (!best || sc > best.sc) best = { it: it, sc: sc, facts: facts.slice(0, 3) };
  });
  return best;
}
/* 대표 기사 한 장: 큰 제목 + 요약 + 이 기사와 맞물린 그날 숫자 + 함께 볼 기사 */
function cardsNewsLead(items, dateTxt, R, total) {
  var lead = cNewsLead(items, R); if (!lead) return null;
  var c = cNew(), g = c.g, P = CARD.PAD, W = CARD.W - P * 2, it = lead.it, ttl = cNewsClean(it.title), desc = cNewsClean(it.desc || "");
  cHead(c, "TODAY'S STORY · " + dateTxt, "오늘 가장 [[관심 가는 기사]]", null, 1, total);
  var y = c.y - 10;
  cRound(g, P, y, cW(g, it.press || "기사", 22, 800) + 32, 40, 20, CARD_C.goldDim); cText(g, it.press || "기사", P + 16, y + 28, 22, 800, CARD_C.warmTxt);
  y += 64;
  var ts = 48; while (ts > 36 && cWrapCount(g, ttl, W, ts, 800) > 3) ts -= 2;
  y = cWrap(g, ttl, P, y + ts, W, ts, 800, CARD_C.txt, ts * 1.3, 3) + 10;
  g.fillStyle = CARD_C.gold; g.fillRect(P, y, 96, 6); y += 34;
  if (desc) y = cWrap(g, desc, P, y + 26, W, 27, 500, CARD_C.txt2, 40, 5) + 16;
  if (lead.facts.length) {
    cBox(g, P, y, W, 44 + lead.facts.length * 40, 16); cText(g, "이 기사와 맞물린 오늘 숫자", P + 24, y + 34, 22, 800, CARD_C.navy);
    lead.facts.forEach(function (f, i) { cText(g, "· " + f, P + 24, y + 70 + i * 40, 26, 700, /-\d/.test(f) ? CARD_C.down : /\+\d/.test(f) ? CARD_C.up : CARD_C.txt); });
    y += 44 + lead.facts.length * 40 + 20;
  }
  var room = CARD.H - 110 - y, others = items.filter(function (x) { return x !== it; }).slice(0, room > 420 ? 4 : 3);
  if (others.length && room > 150) {
    cText(g, "함께 보면 좋은 기사", P + 4, y + 26, 22, 800, CARD_C.sub); y += 44;
    var lh = Math.min(96, Math.floor((room - 60) / others.length)), fs = lh >= 84 ? 27 : 24;
    others.forEach(function (o, i) {
      var yy = y + i * lh; cBox(g, P, yy, W, lh - 10, 14);
      cText(g, String(i + 2), P + 22, yy + (lh - 10) / 2 + 10, 28, 800, CARD_C.gold);
      cText(g, cFit(g, cNewsClean(o.title), W - 70 - (lh >= 84 ? 0 : cW(g, o.press || "", 19, 600) + 20), fs, 700), P + 56, yy + (lh >= 84 ? 38 : (lh - 10) / 2 + 9), fs, 700, CARD_C.txt);
      if (o.press) cText(g, o.press, lh >= 84 ? P + 56 : P + W - 20, lh >= 84 ? yy + 66 : yy + (lh - 10) / 2 + 9, 19, 600, CARD_C.sub, lh >= 84 ? "left" : "right");
    });
  }
  cFoot(c, "출처: " + (it.press || "네이버 뉴스") + " · 제목·요약은 기사 원문 그대로 · 숫자는 종가 기준 자동 집계 · 투자 권유 아님");
  return { name: "N0_대표기사", cv: c.cv };
}
function cardsNews(items, dateTxt, R) {
  var out = [], pages = Math.ceil(items.length / 5); if (!items.length) return out;
  var lead = cardsNewsLead(items, dateTxt, R || (typeof briefState !== "undefined" ? briefState.result : null), pages + 1); if (lead) out.push(lead);
  for (var pg = 0; pg < pages; pg++) {
    var c = cNew(), g = c.g, P = CARD.PAD, W = CARD.W - P * 2, chunk = items.slice(pg * 5, pg * 5 + 5);
    cHead(c, "NEWS BRIEFING · " + dateTxt, pg === 0 ? "아침 뉴스 브리핑 [[" + items.length + "]]" : "아침 뉴스 브리핑 [[" + (pg * 5 + 1) + "~" + Math.min(items.length, pg * 5 + 5) + "]]", null, pg + 1 + (lead ? 1 : 0), pages + (lead ? 1 : 0));
    c.y -= 6;
    var avail = CARD.H - 100 - c.y, bh = Math.floor(avail / chunk.length) - 12;
    chunk.forEach(function (it, i) {
      var n = pg * 5 + i + 1, y = c.y, ttl = cNewsClean(it.title), desc = cNewsClean(it.desc || ""), meta = [it.press, it.cat === "stock" ? "종목" : ""].filter(Boolean).join(" · ");
      cBox(g, P, y, W, bh, 16);
      cText(g, String(n), P + 26, y + 52, 40, 800, CARD_C.gold);
      var tx = P + 26 + cW(g, String(n), 40, 800) + 16, tw = W - (tx - P) - 26;
      // 제목: 최대 2줄, 요약: 남는 줄 수만큼 (2~3줄)
      var ty = cWrap(g, ttl, tx, y + 48, tw, 30, 800, CARD_C.txt, 38, 2);
      var left = bh - (ty - y) - 26, dl = Math.max(0, Math.min(3, Math.floor(left / 29)));
      if (desc && dl) cWrap(g, desc, tx, ty + 2, tw, 22, 500, CARD_C.txt2, 29, dl);
      if (meta) cText(g, meta, P + W - 24, y + bh - 16, 19, 600, CARD_C.sub, "right");
      c.y += bh + 12;
    });
    cFoot(c, "출처: 네이버 뉴스 검색(각 언론사) · 제목·요약은 기사 원문 그대로 · 투자 권유 아님");
    out.push({ name: "N" + (pg + 1) + "_뉴스브리핑", cv: c.cv });
  }
  return out;
}
/* ---------- 채널 브리핑 자료 카드 (5장) ---------- */
var CARD_PLAN_COL = ["#c9a24f", "#1f2a44", "#8a6a1f", "#5b7fb0", "#9aa3b2"];
function cMixName(sym) { return (typeof CH_SHORT !== "undefined" && CH_SHORT[sym]) || cNm(sym); }
function cardsChannel() {
  var R = chState.brief, out = [], T = 5; if (!R) return [];
  var date = cDate(R.asOfUs), P = CARD.PAD, W = CARD.W - P * 2;
  // 1. 미국 증시 요약 — 미국 지표만 + 한국 투자자용 달러/원
  var U = briefCompute(chState.recent, { market: "us" });
  var urow = U.indexRow.concat(R.indexRow.filter(function (x) { return x.sym === "KRW=X"; }));
  var c = cNew(), sp = urow.filter(function (x) { return x.sym === "^GSPC"; })[0], nq = urow.filter(function (x) { return x.sym === "^IXIC"; })[0];
  cHero(c, "US MARKET · " + date + " 마감", "간밤 미국 증시 S&P500", cPct(sp && sp.ret, 2), sp ? cCol(sp.ret) : CARD_C.gold, "나스닥 " + cPct(nq && nq.ret) + " · 공포지수·채권·금·환율까지 한눈에", 1, T);
  var ih = cH(c, urow.length, 72, true);
  urow.forEach(function (x) { cRow(c, x.name, cPct(x.ret), cCol(x.ret), { h: ih, price: cPrice(x.sym, x.last) }); });
  var th = U.themes;
  if (th.length >= 2) cNote(c, "강세 " + th.slice(0, 2).map(function (x) { return x.name; }).join("·") + "  /  약세 " + th.slice(-2).map(function (x) { return x.name; }).join("·"));
  cFoot(c, null, "1_미국증시"); out.push({ name: "1_미국증시", cv: c.cv });
  // 2. MDD
  c = cNew(); var rs = (chState.mdd || []).concat(chState.mddPick || []).filter(function (r) { return !r.err; }).slice(0, 9);
  var deep = rs.filter(function (r) { return r.cur <= -0.1; }).sort(function (a, b) { return a.cur - b.cur; })[0];
  cHead(c, "MDD · " + date, deep ? deep.name + " 고점 대비 [[" + cPct(deep.cur, 0) + "]]" : "대표 자산 대부분 [[고점 근처]]", "지금 주가 · 고점 대비 위치 · 작은 글씨는 역대 하락 중 깊이 순위", 2, T);
  var rh = cH(c, rs.length, 84);
  rs.forEach(function (r) { cRow(c, r.name, cPct(r.cur, 0), r.cur <= -0.1 ? CARD_C.down : CARD_C.txt, { h: rh, price: cPrice(r.sym, cLast(r.sym)), mid: r.cur <= -0.1 ? (r.deeper + 1) + "위/" + r.eps + "회" : "", bar: r.cur }); });
  cFoot(c, "10년치 데이터 · 투자 조언 아님", "2_MDD"); out.push({ name: "2_MDD", cv: c.cv });
  // 3. 지금 상황 맞춤 구성 — 4번 카드 맨 윗줄과 같은 구성
  var plan = chState.plan, pLabel = CH_PLAN_LABEL[plan.key]; c = cNew();
  cHead(c, "ALLOCATION · 지금 상황", "지금은 " + plan.title.split(" — ")[0] + " → [[" + pLabel + "]]", (chState.now && chState.now.why.length) ? "근거: " + chState.now.why.join(" / ") : "두드러진 신호가 없어 평소 균형형을 보여줘요", 3, T);
  var g = c.g, x = P;
  var prow = plan.items.map(function (it) { return { sym: it[0], name: cMixName(it[0]) + " (" + it[0] + ")", w: it[1], why: it[2] }; });
  prow.forEach(function (it, i) { var w = W * it.w / 100; cRound(g, x, c.y, Math.max(8, w - 6), 36, 8, CARD_PLAN_COL[i % 5]); x += w; });
  c.y += 66;
  var per = Math.min(120, Math.floor((CARD.H - 160 - c.y) / prow.length)), two = per >= 112;
  prow.forEach(function (it, i) {
    cBox(g, P, c.y, W, per - 10, 14);
    cRound(g, P + 22, c.y + 20, 18, 18, 5, CARD_PLAN_COL[i % 5]);
    cText(g, it.name, P + 52, c.y + 37, 28, 700, CARD_C.txt);
    cText(g, it.w + "%", CARD.W - P - 22, c.y + 38, 32, 800, CARD_C.txt, "right");
    cText(g, cPrice(it.sym, cLast(it.sym)), CARD.W - P - 110, c.y + 37, 22, 500, CARD_C.sub, "right");
    cWrap(g, it.why, P + 52, c.y + 68, W - 80, 22, 400, CARD_C.txt2, 29, two ? 2 : 1);
    c.y += per;
  });
  cNote(c, "규칙 기반 예시이며 추천이 아니에요. 다음 카드에서 다른 구성과 비교해요.");
  cFoot(c, null, "3_자산배분"); out.push({ name: "3_자산배분", cv: c.cv });
  // 4. 6가지 구성 비교 (1년·3년) — 구성별 종목·비중 함께, 지금 구성을 맨 위에
  c = cNew(); var cmp = (chState.cmp || []).slice().sort(function (a, b) { return (b.key === plan.key) - (a.key === plan.key); });
  function best(i) { var ok = cmp.filter(function (x) { return x.res[i]; }); return ok.slice().sort(function (a, b) { return b.res[i].ret - a.res[i].ret; })[0]; }
  var b1 = best(2), b3 = best(3);
  var ttl = b1 && b3 && b1.key === b3.key ? "1년·3년 모두 1위는 [[" + b1.label + "]]" : [b1 ? "1년 1위 [[" + b1.label + "]]" : "", b3 ? "3년 1위 [[" + b3.label + "]]" : ""].filter(Boolean).join(" · ");
  cHead(c, "BACKTEST · 처음 비중 그대로 뒀다면", ttl || "구성별 성과", "수익률 (괄호: 그 사이 최대 낙폭) · 이름 아래가 실제 담은 종목", 4, T);
  var c1 = CARD.W - P - 180, c2 = CARD.W - P;
  cColHead(c, [["1년", c1], ["3년", c2]]);
  var ch = cH(c, cmp.length, 112, true);
  cmp.forEach(function (x) {
    var a = x.res[2], b = x.res[3], gg = c.g, now = x.key === plan.key, y0 = c.y;
    cBox(gg, P, y0, W, ch - 10, 14);
    if (now) { cRound(gg, P, y0, W, ch - 10, 14, UL.C.goldSoft); cRound(gg, P, y0 + 8, 6, ch - 26, 3, CARD_C.gold); }
    var lx0 = P + 24 + (now ? 10 : 0);
    cText(gg, x.label, lx0, y0 + 42, 30, 800, CARD_C.txt);
    if (now) { var lw = cW(gg, x.label, 30, 800); cRound(gg, lx0 + lw + 12, y0 + 18, 58, 30, 15, CARD_C.gold); cText(gg, "지금", lx0 + lw + 41, y0 + 40, 19, 800, "#fff", "center"); }
    var mix = CH_PLANS[x.key].items.map(function (it) { return cMixName(it[0]) + " " + it[1]; }).join(" · "), mw = c1 - P - 90, ms = 23;
    while (ms > 17 && cW(gg, mix, ms, 500) > mw) ms--;
    cText(gg, cFit(gg, mix, mw, ms, 500), lx0, y0 + 74, ms, 500, CARD_C.sub);
    [[a, c1], [b, c2]].forEach(function (z) {
      cText(gg, z[0] ? cPct(z[0].ret, 0) : "-", z[1] - 24, y0 + 44, 31, 800, z[0] ? cCol(z[0].ret) : CARD_C.sub, "right");
      if (z[0]) cText(gg, "(" + cPct(z[0].mdd, 0) + ")", z[1] - 24, y0 + 74, 20, 400, CARD_C.sub, "right");
    });
    c.y += ch;
  });
  cNote(c, "기간마다 1위가 바뀌어요 — 한 가지에 몰지 않고 나눠 담는 이유예요.");
  cFoot(c, "숫자는 비중(%) · 과거 데이터 · 투자 조언 아님", "4_구성비교"); out.push({ name: "4_구성비교", cv: c.cv });
  // 5. 과거 사례 (지금과 비슷한 것, 없으면 첫 사례)
  var sc = (chState.scen || [])[0]; c = cNew();
  if (sc) {
    var ep = sc.eps[0];
    cHead(c, "HISTORY · " + sc.tag + (sc.now ? " (지금과 비슷)" : ""), ep.name, ep.s.replace(/-/g, ".") + " ~ " + ep.e.slice(5).replace(/-/g, ".") + " 등락 · 작은 숫자는 지금 주가", 5, T);
    var rows = ep.st.filter(function (x) { return x.sym !== "KRW=X"; }).sort(function (a, b) { return b.ret - a.ret; }).slice(0, 6);
    var pops = (ep.pop || []).slice(0, 3), sh2 = cH(c, rows.length + pops.length, 72, false, pops.length ? 60 : 0);
    rows.forEach(function (x) { cRow(c, x.name, cPct(x.ret, 0), cCol(x.ret), { h: sh2, price: cPrice(x.sym, cLast(x.sym)), priceSize: 23 }); });
    if (pops.length) {
      c.y += 12; cLabel(c, "그때 인기 종목은 (최대 낙폭 → 회복)", CARD_C.gold);
      pops.forEach(function (x) { cRow(c, x.name, chFmtRec(x), CARD_C.txt2, { h: sh2, valW: 220, price: cPct(x.dd, 0) }); });
    }
  }
  cFoot(c, "과거 데이터 · 투자 조언 아님", "5_과거사례"); out.push({ name: "5_과거사례", cv: c.cv });
  return out;
}

/* ---------- 미리보기·저장 ---------- */
function cardsOpen(kind) {
  var make0 = kind === "brief" ? cardsBrief : cardsChannel;
  var make = function () { return ulDeckWrap(make1, kind === "brief" ? cBriefCover(briefState.result) : cChannelCover()); };
  var make1 = function () {   // 맨 앞에 '오늘의 핵심 이슈 5' 표지 카드
    CARD_STYLE = kind === "brief" ? "event" : "regular";   // 오늘의 브리핑(전일 정리)은 이벤트성 → 검정 머리, 채널 자료는 정기 → 남색 머리
    CARD_SERIES = kind === "brief" ? "DAILY · 전일 정리" : "CHANNEL · " + cDate(Date.now());
    CARD_UNIT = kind === "brief" && briefState.market === "coin" ? "코인" : "";
    CARD_MKT = kind === "brief" ? cMktInfo(briefState.result) : null;
    if (CARD_MKT) CARD_SERIES = "DAILY · " + CARD_MKT.name + " 전일 정리";
    var list = make0();
    try {
      var iss = kind === "brief" ? (typeof issuesCompute === "function" && briefState.recent ? issuesCompute(briefState.recent, { market: briefState.market, popular: briefState.popular }) : null)
        : (chState && chState.issues);
      if (list.length && iss && iss.length) list.unshift({ name: "0_핵심이슈5", cv: issuesCard(iss) });
      // v10.0: 뉴스 브리핑 카드는 오늘의 브리핑 덱에서 빠짐 (헤드라인·오늘 한 장에만 기사를 쓴다)
    } catch (e) { console.warn(e); }
    return list;
  };
  var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  var btn = document.getElementById(kind === "brief" ? "briefCards" : "chCards"), old = btn ? btn.innerHTML : "";
  if (btn) btn.textContent = "만드는 중…";
  var mkt = kind === "brief" && typeof briefState !== "undefined" ? (briefState.market || "all") : null;
  ready.then(function () { return mkt ? cardsPrefetch(mkt) : null; }).then(function () { return kind === "brief" ? cardsNewsFetch(briefState.result).catch(function () { return []; }) : null; }).then(function () {
    // 1차로 그려 쓰인 글자를 모으고 → 그 글자의 웹폰트를 받아 → 다시 그린다 (폰트가 늦게 와서 기본 글꼴로 저장되는 것 방지)
    CARD_TXT = "";
    try { make(); } catch (e) {}
    if (!document.fonts || !document.fonts.load) return;
    var txt = CARD_TXT.replace(/\s+/g, "");
    return Promise.all([400, 500, 600, 700, 800].map(function (w) { return document.fonts.load(w + " 40px \"Pretendard Variable\"", txt).catch(function () {}); }));
  }).then(function () {
    if (btn) btn.innerHTML = old;
    var list;
    try { list = make(); } catch (e) { console.warn(e); list = []; }
    CARD_STYLE = "regular"; CARD_SERIES = ""; CARD_UNIT = ""; CARD_MKT = null;
    if (!list.length) { alert("아직 데이터가 다 준비되지 않았어요. 잠시 뒤 다시 눌러 주세요."); return; }
    var day = (typeof kstToday === "function" ? kstToday() : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)).replace(/-/g, "");   /* v12.91 파일 이름 날짜를 한국 날짜로(전엔 오전 9시 전에 만들면 어제 날짜) */
    var box = document.createElement("div");
    var mk = mkt;
    var mkHtml = mk ? '<div class="pills" style="margin-bottom:10px">' + Object.keys(BRIEF_MKT).map(function (k) {
      return '<button data-cm="' + k + '"' + (k === mk ? ' class="active"' : '') + '>' + BRIEF_MKT[k] + '</button>'; }).join("") + '</div>' : "";
    box.innerHTML = mkHtml + (typeof thrPanelHtml === "function" ? thrPanelHtml(kind === "brief" ? THR_TOPIC[mk || "all"] : "주식") : "") + '<div class="row" style="gap:8px;margin-bottom:12px"><button class="primary" data-act="all">⬇ 전부 저장</button>' +
      (navigator.canShare ? '<button class="chip" data-act="share">↗ 공유 (인스타·카톡)</button>' : '') +
      '<span class="briefDim">1080×1350 · 인스타 4:5 · 저장이 안 되면 이미지를 길게 눌러 저장 · 장마다 따로 올려도, 묶어서 올려도 돼요</span></div><div class="cardsWrap"></div>';
    var wrap = box.querySelector(".cardsWrap");
    if (typeof thrBind === "function") try {
      var names = list.map(function (it) { return it.name; });
      var Rk = kind === "brief" ? briefState.result : chState.brief;
      var issK = kind === "brief" ? (typeof issuesCompute === "function" && briefState.recent ? issuesCompute(briefState.recent, { market: briefState.market, popular: briefState.popular }) : []) : (chState.issues || []);
      thrBind(box, thrDaily(Rk, issK, names));
    } catch (e) { console.warn(e); }
    Array.prototype.forEach.call(box.querySelectorAll("[data-cm]"), function (b) {
      b.onclick = function () { switchBriefMarket(b.getAttribute("data-cm")); cardsOpen("brief"); };
    });
    list.forEach(function (it, i) {
      it.url = it.cv.toDataURL("image/png"); it.file = "uphill.lab_" + (kind === "brief" ? "오늘" + (mk && mk !== "all" ? "_" + BRIEF_MKT[mk] : "") : "채널") + "_" + day + "_" + it.name + ".png";
      var f = document.createElement("figure");
      f.innerHTML = '<img alt=""><figcaption><span>' + (i + 1) + '. ' + it.name.replace(/^\d_/, "") + '</span><button class="chip" style="padding:3px 10px;font-size:11px">저장</button></figcaption>';
      f.querySelector("img").src = it.url;
      f.querySelector("button").onclick = function () { cardsDownload(it); };
      wrap.appendChild(f);
    });
    box.querySelector('[data-act="all"]').onclick = function () { list.forEach(function (it, i) { setTimeout(function () { cardsDownload(it); }, i * 400); }); };
    var sh = box.querySelector('[data-act="share"]');
    if (sh) sh.onclick = function () {
      Promise.all(list.map(function (it) { return new Promise(function (ok) { it.cv.toBlob(function (b) { ok(new File([b], it.file, { type: "image/png" })); }, "image/png"); }); }))
        .then(function (files) { if (navigator.canShare({ files: files })) return navigator.share({ files: files }); alert("이 기기는 여러 장 공유를 지원하지 않아요. 한 장씩 저장해 주세요."); })
        .catch(function () {});
    };
    infoModal.open("🃏 " + (kind === "brief" ? (mk && mk !== "all" ? BRIEF_MKT[mk] + " " : "") + "오늘의 브리핑" : "채널 브리핑") + " 카드 " + list.length + "장", box);
    if (typeof ocHook === "function") try { ocHook(kind, list.map(function (it) { return it.name; }), box); } catch (e) { console.warn(e); }
  });
}
function cardsDownload(it) { var a = document.createElement("a"); a.href = it.url; a.download = it.file; document.body.appendChild(a); a.click(); a.remove(); }

(function () {
  var b = document.getElementById("briefCards"); if (b) b.onclick = function () { cardsOpen("brief"); };
  var c = document.getElementById("chCards"); if (c) c.onclick = function () { cardsOpen("channel"); };
})();

/* ============================================================ v12.25 시장 국기 · 모노그램 배지 · 시총 상위 8 · 인기 ETF (마감 브리핑 · 오늘 한 장 공용) ============================================================
   로고는 각 회사의 상표라 그리지 않는다 — 우리 색(먹색 바탕 + 금색 글자)의 약자 배지로 통일한다. 국기는 단순화한 도형으로 직접 그린다(이모지 국기는 윈도에서 글자로 보임). */
var CAP8 = {
  us: [["NVDA", "엔비디아"], ["MSFT", "마이크로소프트"], ["AAPL", "애플"], ["GOOGL", "알파벳"], ["AMZN", "아마존"], ["META", "메타"], ["AVGO", "브로드컴"], ["TSLA", "테슬라"]],
  kr: [["005930.KS", "삼성전자"], ["000660.KS", "SK하이닉스"], ["373220.KS", "LG에너지솔루션"], ["207940.KS", "삼성바이오로직스"], ["005380.KS", "현대차"], ["012450.KS", "한화에어로스페이스"], ["105560.KS", "KB금융"], ["000270.KS", "기아"]],
  coin: [["BTC-USD", "비트코인"], ["ETH-USD", "이더리움"], ["XRP-USD", "리플"], ["BNB-USD", "BNB"], ["SOL-USD", "솔라나"], ["DOGE-USD", "도지코인"], ["ADA-USD", "에이다"], ["TRX-USD", "트론"]]
};
var ETF_POP = {
  us: [["SPY", "S&P500 ETF"], ["QQQ", "나스닥100 ETF"], ["SCHD", "미국 배당 ETF"], ["SOXX", "반도체 ETF"], ["TQQQ", "나스닥100 3배"], ["JEPI", "커버드콜 ETF"]],
  kr: [["069500.KS", "KODEX 200"], ["122630.KS", "KODEX 레버리지"], ["114800.KS", "KODEX 인버스"], ["360750.KS", "TIGER 미국S&P500"], ["133690.KS", "TIGER 미국나스닥100"]]
};
/* 종목 하루 숫자: 앱 스냅샷(다른 카드와 같은 출처) → 없으면 전체 시장 요약 */
function cStatAny(sym) {
  var r = typeof briefState !== "undefined" && briefState.recent, d = r && r.symbols && r.symbols[sym];
  if (d && typeof briefStats === "function") { var st = briefStats(sym, d, "day"); if (st && isFinite(st.ret1)) return { last: st.last, ret1: st.ret1 }; }
  var mk = /\.K[SQ]$/.test(sym) ? "kr" : "us", U = typeof DL_UNI !== "undefined" && DL_UNI[mk] && DL_UNI[mk].doc;
  if (U) { var row = U.rows.filter(function (x) { return x.s === sym; })[0]; if (row && isFinite(row.r1) && !row.stale && row.d && U.asOfD && row.d === U.asOfD) return { last: row.c, ret1: row.r1 }; }   // v12.29 마지막 거래일 값일 때만
  return null;
}
/* 시총 상위 8: 국내는 전체 시장 요약(네이버 시총 순, 우선주 제외)이 있으면 그 순서, 없으면 기준 목록. 미국·코인은 기준 목록 */
function cCap8(mk) {
  var base = CAP8[mk] || [], out = [];
  var U = mk === "kr" && typeof DL_UNI !== "undefined" && DL_UNI.kr && DL_UNI.kr.doc;
  var list = U ? U.rows.filter(function (x) { return x && x.n && !/우[BC]?$|우\(전환\)$/.test(x.n); }).slice(0, 8).map(function (x) { return [x.s, x.n]; }) : base;
  list.forEach(function (p) { var st = cStatAny(p[0]); if (st) out.push({ sym: p[0], name: p[1], ret: st.ret1, last: st.last }); });
  return { rows: out, src: U ? "네이버 시총 순" : "기준 목록" };
}
function cEtfPop(mk) { return (ETF_POP[mk] || []).map(function (p) { var st = cStatAny(p[0]); return st ? { sym: p[0], name: p[1], ret: st.ret1, last: st.last } : null; }).filter(Boolean); }
/* 약자 배지: 미국 = 티커, 국내 = 영문 접두(SK·LG·KB) 또는 이름 첫 글자, 코인 = 티커 */
function cMonoTxt(sym, name) { if (/-USD$/.test(sym)) return sym.replace(/-USD$/, "").slice(0, 4); if (!/\.K[SQ]$/.test(sym)) return sym.replace(/-.*/, "").slice(0, 4); var m = String(name).match(/^[A-Z&]{2,3}/); return m ? m[0] : String(name).slice(0, 1); }
/* v12.30 회사 로고: icons/logo/<티커 또는 6자리 코드>.png (원형·바깥 투명). 있으면 로고, 없으면 약자 배지.
   카드는 그림판에 바로 그리므로 미리 불러 둔다(같은 사이트 파일이라 저장이 막히지 않음). 새 로고는 폴더에 넣고 아래 목록에 이름만 추가 */
var LOGO_HAVE = ["000270", "000660", "000810", "005380", "005930", "005935", "009150", "010120", "012330", "012450", "028260", "032830", "034020", "034730", "035420", "055550", "066570", "068270", "086790", "096770", "105560", "207940", "329180", "373220", "402340", "AAPL", "AMD", "AMZN", "AVGO", "BCH", "BNB", "BRK-B", "BTC", "DOGE", "ETH", "GOOG", "GOOGL", "JPM", "LLY", "META", "MSFT", "MU", "NVDA", "SOL", "TRX", "TSLA", "USDC", "USDT", "WMT", "XRP"];
var LOGO = {}, LOGO_P = null;
function cLogoKey(sym) { return String(sym || "").replace(/\.K[SQ]$/, "").replace(/-USD$/, ""); }   // 코인: BTC-USD → BTC
function cLogoReady() {
  if (LOGO_P) return LOGO_P;
  LOGO_P = Promise.all(LOGO_HAVE.map(function (k) { return new Promise(function (res) { var im = new Image(); im.onload = function () { LOGO[k] = im; res(); }; im.onerror = function () { res(); }; im.src = "icons/logo/" + encodeURIComponent(k) + ".png?v=" + (typeof SM_VER !== "undefined" ? SM_VER : "1"); }); }));
  return LOGO_P;
}
if (typeof window !== "undefined") window.addEventListener("load", function () { setTimeout(cLogoReady, 1500); });
function cMono(g, x, y, sz, sym, name) {
  var im = LOGO[cLogoKey(sym)];
  if (im && im.complete && im.naturalWidth) { g.drawImage(im, x, y, sz, sz); return; }   // 로고는 원형 그대로(배경 없음)
  cRound(g, x, y, sz, sz, sz * 0.24, "#14161c");
  var t = cMonoTxt(sym, name), fs = Math.round(sz * (t.length <= 1 ? 0.5 : t.length === 2 ? 0.42 : t.length === 3 ? 0.34 : 0.29));
  cText(g, t, x + sz / 2, y + sz / 2 + fs * 0.36, fs, 900, "#e6c57a", "center");
}
/* 국기 (h = 높이). us: 13줄 + 파란 칸, kr: 태극 + 네 괘(단순화) */
function cFlag(g, x, y, h, k) {
  if (k === "us") {
    var w = Math.round(h * 1.9); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (var i = 0; i < 13; i++) { g.fillStyle = i % 2 ? "#ffffff" : "#b22234"; g.fillRect(x, y + h * i / 13, w, h / 13 + 0.6); }
    var cw = w * 0.4, ch = h * 7 / 13; g.fillStyle = "#3c3b6e"; g.fillRect(x, y, cw, ch);
    g.fillStyle = "#ffffff"; for (var r = 0; r < 5; r++) for (var c2 = 0; c2 < 6; c2++) { var px = x + cw * (c2 + 0.5 + (r % 2) * 0.25) / 6.3, py = y + ch * (r + 0.6) / 5.4; g.beginPath(); g.arc(px, py, Math.max(0.8, h * 0.022), 0, Math.PI * 2); g.fill(); }
    g.restore(); g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); return w;
  }
  if (k === "kr") {
    var w2 = Math.round(h * 1.5), cx = x + w2 / 2, cy = y + h / 2, R2 = h * 0.25, ang = Math.atan2(2, 3);
    g.fillStyle = "#ffffff"; g.fillRect(x, y, w2, h); g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w2 - 1, h - 1);
    g.save(); g.translate(cx, cy); g.rotate(ang);
    g.fillStyle = "#cd2e3a"; g.beginPath(); g.arc(0, 0, R2, Math.PI, 0); g.fill();
    g.fillStyle = "#0047a0"; g.beginPath(); g.arc(0, 0, R2, 0, Math.PI); g.fill();
    g.fillStyle = "#cd2e3a"; g.beginPath(); g.arc(R2 / 2, 0, R2 / 2, 0, Math.PI); g.fill();
    g.fillStyle = "#0047a0"; g.beginPath(); g.arc(-R2 / 2, 0, R2 / 2, Math.PI, 0); g.fill();
    g.restore();
    // 괘: [각도, 패턴(1=이어진 막대, 0=끊긴 막대) 바깥→안]
    var bw = h * 0.25, bh = h * 0.04, gap = h * 0.025, dist = h * 0.38;
    [[Math.PI + ang, [1, 1, 1]], [-ang, [0, 1, 0]], [ang, [0, 0, 0]], [Math.PI - ang, [1, 0, 1]]].forEach(function (q) {
      g.save(); g.translate(cx + Math.cos(q[0]) * dist, cy + Math.sin(q[0]) * dist); g.rotate(q[0] + Math.PI / 2); g.fillStyle = "#111111";
      q[1].forEach(function (solid, j) { var yy = (j - 1) * (bh + gap) - bh / 2; if (solid) g.fillRect(-bw / 2, yy, bw, bh); else { g.fillRect(-bw / 2, yy, bw * 0.45, bh); g.fillRect(bw * 0.05, yy, bw * 0.45, bh); } });
      g.restore();
    });
    return w2;
  }
  return 0;
}
