/* ============================================================ v12.71 국내 마감 자료 카드 4종 — 서버 op=kr(네이버 급등락 순위·업종, 외국인·기관 순매수, 지수 수급) + 오늘 브리핑(news·points·sectors)
   kr-news   오늘의 주요 뉴스 — 기사 12~13개 + 핵심 포인트 5 (브리핑의 news·points)
   kr-sector 섹터별 주도주 — 급등 상위를 업종으로 묶고, 브리핑의 sectors.why 를 붙인다
   kr-flow   수급 — 외국인·기관 순매수·순매도 상위 + 지수 수급(개인·외국인·기관)
   kr-close  마감 한 장 — 코스피·코스닥 상자(종가·등락·20일 흐름·수급·상승/하락) + 핫테마 3열
   원칙: 못 읽은 칸은 그리지 않는다(빈 자리 대신 '자료 없음' 한 줄).
   ============================================================ */
var KRX = { data: null, busy: false };
function krxDay() { return smKstDay(); }
/* v12.91 카드에 쓸 수 있는 네이버 자료인지 — 장중 값이거나 앱 종가와 날짜가 다르면 쓰지 않는다(다른 날 숫자가 한 장에 섞이지 않게) */
function krxWhy(K) {
  if (!K) return "아직 못 받음"; if (!K.tradeDay) return "";   // 예전 서버 응답: 날짜 정보가 없어 그대로 사용
  if (K.live) return "지금은 장중이라 마감 값이 아니에요 (15:45 이후 다시 받기)";
  var R = typeof krFrame === "function" ? krFrame() : null, d = R && R.asOfKr ? new Date(R.asOfKr + 9 * 3600e3).toISOString().slice(0, 10) : "";
  if (d && d !== K.tradeDay) return "네이버 자료는 " + K.tradeDay.slice(5) + " 장 · 앱 종가는 " + d.slice(5) + " — 날짜가 달라 섞지 않아요 (데이터 센터에서 아침 수집 후 다시)";
  return "";
}
function krxData() { var K = KRX.data || krxCached(); return K && !krxWhy(K) ? K : null; }
function krxCached() { try { var j = JSON.parse(localStorage.getItem("sm.kr:" + krxDay()) || "null"); return j && j.ok ? j : null; } catch (e) { return null; } }
function krxLoad(fresh) {
  if (!fresh) { var c = KRX.data || krxCached(); if (c && Date.now() - (c.at || 0) < 20 * 60e3) { KRX.data = c; return Promise.resolve(c); } }
  if (KRX.busy) return KRX.busy;
  KRX.busy = smDailyPost({ fresh: fresh ? 1 : 0, _op: "kr" }).then(function (j) { if (!j || !j.ok) throw new Error((j && j.reason) || "서버 응답 없음"); KRX.data = j; try { localStorage.setItem("sm.kr:" + krxDay(), JSON.stringify(j)); } catch (e) {} return j; }).finally(function () { KRX.busy = false; });
  return KRX.busy;
}
/* smDailyPost 는 op=claude 로 보낸다 — _op 가 있으면 그 op 로 */
(function () { var p0 = smDailyPost; smDailyPost = function (payload) { if (payload && payload._op) { var op = payload._op, tok = ""; try { tok = (typeof OWNER !== "undefined" && OWNER.token) || localStorage.getItem("sm.owner") || ""; } catch (e) {} var body = Object.assign({}, payload); delete body._op; return fetch("/api/channel?op=" + op, { method: "POST", headers: { "content-type": "application/json", "x-owner": tok }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }); } return p0.apply(this, arguments); }; })();
function krxFull() { return typeof smDailyFull === "function" ? smDailyFull() : null; }
function krxPct(v, d) { return v == null ? "-" : (v > 0 ? "+" : "") + v.toFixed(d == null ? 2 : d) + "%"; }
function krxEok(v) { if (v == null) return "-"; var a = Math.abs(v), s = a >= 10000 ? (a / 10000).toFixed(1) + "조" : Math.round(a).toLocaleString() + "억"; return (v < 0 ? "-" : "+") + s; }   // 억원 단위 입력
/* 급등 상위 → 업종 묶음 (코스피+코스닥, 업종 없는 종목은 '개별') */
function krxSectors(K, n) {
  var all = (K.up.kospi || []).map(function (x) { return Object.assign({ mk: "코스피" }, x); }).concat((K.up.kosdaq || []).map(function (x) { return Object.assign({ mk: "코스닥" }, x); })).filter(function (x) { return x.ret != null && x.ret > 0; });
  /* v12.81 네이버 급등 목록에 업종이 비면 앱 유니버스(코스피200)의 업종으로 채우고, 업종 묶음이 모자라면 유니버스 전체를 업종별로 묶어 보탠다 */
  var RK = krFrame(), U = {}; ((RK && RK.uniStocks) || []).forEach(function (x) { U[String(x.sym).replace(/\.K[SQ]$/, "")] = x; });
  all.forEach(function (x) { if (!x.sec && U[x.code] && U[x.code].sec) x.sec = U[x.code].sec; });
  var by = {}; all.forEach(function (x) { var k = x.sec || "개별"; (by[k] = by[k] || []).push(x); });
  var S = Object.keys(by).map(function (k) { var L = by[k].sort(function (a, b) { return b.ret - a.ret; }); return { name: k, items: L, score: L.length * 2 + L.slice(0, 3).reduce(function (s, x) { return s + x.ret; }, 0) / 10, n: L.length }; });
  var F = krxFull(), W = {}; ((F && F.data && F.data.sectors) || []).forEach(function (s) { W[s.name] = s; });
  S.forEach(function (s) { var w = W[s.name] || Object.keys(W).map(function (k) { return W[k]; }).filter(function (w) { return (w.names || []).some(function (nm) { return s.items.some(function (x) { return x.name === nm; }); }); })[0]; s.why = w ? w.why : ""; });
  var multi = S.filter(function (s) { return s.name !== "개별" && s.n >= 2; }), singles = [].concat.apply([], S.filter(function (s) { return s.name === "개별" || s.n < 2; }).map(function (s) { return s.items; })).sort(function (a, b) { return b.ret - a.ret; });
  multi.sort(function (a, b) { return b.score - a.score; });
  var out = multi.slice(0, n || 6);
  if (out.length < Math.min(3, n || 6) && RK && (RK.uniStocks || []).length) {   // 유니버스(코스피200) 업종 묶음으로 보강
    var used = {}; out.forEach(function (x) { used[x.name] = 1; });
    usSectors(RK, 8).filter(function (g) { return !used[g.name] && g.avg > 0; }).forEach(function (g) { if (out.length < (n || 6)) out.push({ name: g.name, items: g.items, n: g.n, why: g.why || "", avg: g.avg, up: g.up, uni: true }); });
  }
  if (singles.length && out.length < (n || 6)) out.push({ name: "개별 급등", items: singles, n: singles.length, why: "", single: true });
  return out;
}
function krFrame() { var F = typeof smMkFrame === "function" ? smMkFrame("kr") : null; return F && F.R ? F.R : null; }
/* ---------- 그리기 도우미 (1080×1350 · 흰 종이 · 위 검정 띠) ---------- */
var KX = { W: 1080, H: 1350, P: 56, ink: "#0f1216", gold: "#80590a", paper: "#ffffff", up: "#e0322b", dn: "#1f5fe0", sub: "#59606c", line: "#e4e5e8", box: "#f3f4f6", soft: "#f3f4f6" };
function kxNew(title, sub, page, total, tag) {
  var cv = document.createElement("canvas"); cv.width = KX.W; cv.height = KX.H; var g = cv.getContext("2d"); g.textBaseline = "alphabetic";
  ulPaper(g, KX.W, KX.H); ulMark(g, KX.P, 26, 28); cText(g, "우상향연구소", KX.P + 40, 48, 21, 800, KX.ink);
  var xr = KX.W - KX.P; if (total + (UL.totAdd || 0) > 1) xr = ulSteps(g, xr, 52, page + (UL.pgOff || 0), total + (UL.totAdd || 0)) - 18; cText(g, cDate(KX.dayT || Date.now()) + " · " + (tag || "국내 마감"), xr, 48, 21, 600, KX.sub, "right");
  var sw = sub ? Math.min(330, cW(g, sub, 21, 500)) : 0; ulTxt(g, title, KX.P, 112, KX.W - KX.P * 2 - (sw ? sw + 24 : 0), 48, 900, KX.ink); if (sub) ulTxt(g, sub, KX.W - KX.P, 110, 330, 21, 500, KX.sub, "right");
  g.fillStyle = KX.ink; g.fillRect(KX.P, 128, KX.W - KX.P * 2, 3); UL.heads.push(title);
  return { cv: cv, g: g, y: 148 };
}
function kxFoot(c, src) {
  var g = c.g, y0 = KX.H - 52; g.fillStyle = KX.line; g.fillRect(KX.P, y0, KX.W - KX.P * 2, 2);
  ulTxt(g, src || "네이버 증권 집계 · 종가 기준 · 투자 권유 아님", KX.P, y0 + 32, KX.W - KX.P * 2 - 190, 18, 500, UL.C.mute);
  cText(g, "@uphill.lab", KX.W - KX.P, y0 + 33, 21, 800, KX.ink, "right");
}
function kxEmpty(c, msg) { cText(c.g, msg, KX.W / 2, c.y + 120, 24, 700, KX.sub, "center"); }
var KX_CAT = { 반도체: "#2456b7", 정책: "#1d7f55", 금리: "#7a4ea8", 환율: "#b9600f", 실적: "#c03b3b", 수급: "#1f3a68", 부동산: "#8a6d2b", 코인: "#d97706", 해외: "#0e7490", 산업: "#4b5563" };
/* v12.85 뉴스 개수는 격자에 맞게 12 또는 16 (많으면 자르고, 모자라면 있는 만큼) */
function krxNewsList() {
  var F = krxFull(), N = F && F.data ? (F.data.news || []).filter(function (x) { return x && x.title; }) : []; N = N.length >= 16 ? N.slice(0, 16) : N.length >= 12 ? N.slice(0, 12) : N;
  /* v12.86 같은 분류끼리 묶어 번호를 다시 — 분류 순서는 Claude가 처음 쓴 순서(대개 중요도 순) */
  var order = [], key = function (x) { return String(x.cat || "기타").trim(); }; N.forEach(function (x) { if (order.indexOf(key(x)) < 0) order.push(key(x)); });
  return N.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) { return order.indexOf(key(a.x)) - order.indexOf(key(b.x)) || a.i - b.i; }).map(function (o) { return o.x; });
}
/* 한 장 핵심 요약 — 전부 한 장에: 12개 = 3×4, 16개 = 4×4, 그 밖 = 2×n · 아래 핵심 포인트 띠 */
function krxNewsOne() {
  var N = krxNewsList(), F = krxFull(), PT = F && F.data ? (F.data.points || []).slice(0, 5) : [];
  if (!N.length) throw new Error("오늘 브리핑에 뉴스 목록(news)이 없어요");
  var c = kxNew("오늘의 주요 뉴스", "핵심만 " + N.length + "개", 1, 1, "오늘"), g = c.g, n = N.length, cols = n === 16 ? 4 : n === 12 || n === 9 ? 3 : n <= 4 ? 1 : 2, rows = Math.ceil(n / cols), gap = 12;
  var ptH = PT.length ? 64 + Math.ceil(PT.length / (cols >= 3 ? 5 : 3)) * 58 : 0, top = c.y - 8, bottom = KX.H - 60 - 10 - ptH, cw = (KX.W - KX.P * 2 - gap * (cols - 1)) / cols, ch = Math.floor((bottom - top - gap * (rows - 1)) / rows);
  var tf = Math.max(16, Math.min(cols >= 4 ? 21 : cols === 3 ? 24 : 28, Math.round(ch / 10))), pf = Math.max(12, Math.min(cols >= 4 ? 15 : cols === 3 ? 17 : 19, Math.round(tf * 0.74)));   // v12.85 칸 높이에 맞춰 글씨를 키운다
  N.forEach(function (it, i) {
    var x = KX.P + (i % cols) * (cw + gap), y = top + Math.floor(i / cols) * (ch + gap), catT = String(it.cat || "뉴스").slice(0, 6), col = KX_CAT[Object.keys(KX_CAT).filter(function (k) { return catT.indexOf(k) >= 0; })[0]] || "#4b5563";
    cRound(g, x, y, cw, ch, 14, KX.box, KX.line); g.fillStyle = col; g.fillRect(x, y + 12, 5, ch - 24);
    cRound(g, x + 14, y + 12, 34, 28, 8, KX.up); cText(g, String(i + 1), x + 31, y + 32, 17, 900, "#fff", "center");
    var cw2 = cW(g, catT, 13, 800) + 18; cRound(g, x + 54, y + 14, cw2, 24, 6, col); cText(g, catT, x + 54 + cw2 / 2, y + 31, 13, 800, "#fff", "center");
    if (it.press && cols <= 3) cText(g, cFit(g, String(it.press), cw - 80 - cw2, 12, 600), x + cw - 12, y + 31, 12, 600, KX.sub, "right");
    var ty = y + 48 + tf, ly = cWrap(g, String(it.title || ""), x + 16, ty, cw - 28, tf, 900, KX.ink, tf * 1.3, cols >= 3 ? 3 : 2);
    var room = y + ch - 10 - ly, maxP = Math.max(0, Math.min(3, Math.floor(room / (pf * 1.55))));
    (it.pts || []).slice(0, maxP).forEach(function (pt, k) { var py = ly + 4 + k * pf * 1.55; g.fillStyle = KX.gold; g.fillRect(x + 16, py - pf * 0.55, 5, 5); cText(g, cFit(g, String(pt), cw - 40, pf, 600), x + 26, py, pf, 600, "#2a2f3a"); });
  });
  if (PT.length) {
    var y0 = bottom + 10; cRound(g, KX.P, y0, KX.W - KX.P * 2, ptH - 6, 16, KX.ink); cText(g, "오늘의 핵심 포인트", KX.P + 20, y0 + 34, 18, 900, KX.gold);
    var per = cols >= 3 ? 5 : 3, pw = (KX.W - KX.P * 2 - 40 - (per - 1) * 10) / per;
    PT.forEach(function (pt, i) { var x = KX.P + 20 + (i % per) * (pw + 10), y = y0 + 48 + Math.floor(i / per) * 58; cRound(g, x, y, pw, 50, 10, "#232733"); cText(g, cFit(g, "✓ " + String(pt.t || ""), pw - 16, 14, 900), x + 8, y + 20, 14, 900, "#f3efe6"); cText(g, cFit(g, String(pt.d || ""), pw - 16, 11, 600), x + 8, y + 40, 11, 600, "#b9b3a8"); });
  }
  kxFoot(c, "기사 요약 · 출처 각 언론사 · 투자 권유 아님"); return c.cv;
}
/* ---------- 1) 오늘의 주요 뉴스 ---------- */
function krxNewsDeck() {
  var N = krxNewsList(), F = krxFull(), PT = F && F.data ? (F.data.points || []) : [];
  if (!N.length) throw new Error("오늘 브리핑에 뉴스 목록(news)이 없어요 — 작업실 \'지금 할 일\'에서 새 프롬프트로 다시 받으세요");
  var per = 4, pages = Math.ceil(N.length / per), total = pages + (PT.length ? 1 : 0), out = [];
  for (var p = 0; p < pages; p++) {
    var c = kxNew("오늘의 주요 뉴스", "핵심만 " + N.length + "개 기사", p + 1, total), g = c.g, items = N.slice(p * per, p * per + per), h = Math.floor((KX.H - 60 - c.y - 10) / per);
    items.forEach(function (it, i) {
      var y = c.y + i * h, no = p * per + i + 1, col = KX_CAT[String(it.cat || "").slice(0, 3)] || KX_CAT[Object.keys(KX_CAT).filter(function (k) { return String(it.cat || "").indexOf(k) >= 0; })[0]] || "#4b5563";
      cRound(g, KX.P, y, KX.W - KX.P * 2, h - 16, 18, KX.box, KX.line);
      cRound(g, KX.P + 22, y + 22, 58, 40, 10, KX.up); cText(g, String(no), KX.P + 51, y + 51, 26, 900, "#fff", "center");
      var cat = String(it.cat || "뉴스").slice(0, 6), cw = cW(g, cat, 17, 800) + 28; cRound(g, KX.P + 92, y + 26, cw, 32, 8, col); cText(g, cat, KX.P + 92 + cw / 2, y + 49, 17, 800, "#fff", "center");
      if (it.press) cText(g, cFit(g, String(it.press), 220, 16, 600), KX.W - KX.P - 22, y + 49, 16, 600, KX.sub, "right");
      var y2 = cWrap(g, String(it.title || ""), KX.P + 22, y + 104, KX.W - KX.P * 2 - 44, 31, 900, KX.ink, 38, 2);
      (it.pts || []).slice(0, 3).forEach(function (pt, k) { cText(g, "•", KX.P + 26, y2 + 8 + k * 30, 20, 800, KX.gold); cText(g, cFit(g, String(pt), KX.W - KX.P * 2 - 70, 20, 600), KX.P + 48, y2 + 8 + k * 30, 20, 600, "#2a2f3a"); });
    });
    kxFoot(c, "기사 요약 · 출처 각 언론사 · 투자 권유 아님"); out.push({ name: "뉴스" + (p + 1), cv: c.cv });
  }
  if (PT.length) {
    var c2 = kxNew("오늘의 핵심 포인트", PT.length + "가지", total, total), g2 = c2.g, hh = Math.floor((KX.H - 60 - c2.y - 10) / PT.length);
    PT.forEach(function (pt, i) { var y = c2.y + i * hh; cRound(g2, KX.P, y, KX.W - KX.P * 2, hh - 16, 18, i % 2 ? KX.box : KX.soft, KX.line); cRound(g2, KX.P + 22, y + hh / 2 - 30, 44, 44, 22, KX.gold); cText(g2, "✓", KX.P + 44, y + hh / 2 + 5, 24, 900, KX.ink, "center"); cText(g2, cFit(g2, String(pt.t || ""), 300, 30, 900), KX.P + 86, y + hh / 2 - 6, 30, 900, KX.ink); cWrap(g2, String(pt.d || ""), KX.P + 86, y + hh / 2 + 30, KX.W - KX.P * 2 - 120, 21, 600, KX.sub, 27, 2); });
    kxFoot(c2, "오늘 브리핑 정리 · 투자 권유 아님"); out.push({ name: "핵심포인트", cv: c2.cv });
  }
  return out;
}
/* ---------- 2) 섹터별 주도주 ---------- */
/* ---------- 3) 수급 ---------- */
function krxFlowDeck() {
  /* v12.93 순매매 순위는 그 자체로 한 장짜리 자료라 '자기 날짜'만 맞게 적으면 된다 — 네이버는 장 마감 뒤 저녁까지 전날 순위를 주므로 지수(오늘)와 날짜가 다를 수 있다.
     지수 수급 한 줄은 순매매 순위와 같은 날이고 장중이 아닐 때만 같이 싣는다. */
  var K = KRX.data || krxCached(); if (!K) throw new Error("국내 수급 자료를 아직 못 받았어요 — 작업실 \'데이터 현황\'에서 받기");
  var invD = K.invDate || K.tradeDay || "", same = !K.tradeDay || (invD === K.tradeDay && !K.live);
  if (K.live && !K.invDate) throw new Error("지금은 장중이라 마감 순매매가 아니에요 (15:45 이후 다시 받기)");
  var I = K.investor || {}, ik = same && K.index && K.index.kospi, iq = same && K.index && K.index.kosdaq, out = [];
  var has = function (a, b) { return I[a] && I[a][b] && I[a][b].length; };
  if (!has("foreign", "buy") && !has("inst", "buy")) throw new Error("외국인·기관 순매매 자료를 못 읽었어요 — " + (K.miss || []).filter(function (m) { return /investor/.test(m); }).join(" / "));
  KX.dayT = invD ? Date.parse(invD + "T00:00:00+09:00") : 0;
  [["buy", "순매수 상위"], ["sell", "순매도 상위"]].forEach(function (t, pi) {
    var c = kxNew("주체별 " + t[1], "외국인 · 기관 (금액 기준)", pi + 1, 2), g = c.g, y0 = c.y;
    // 지수 수급 머리
    if (ik && (ik.foreign != null || ik.indiv != null)) { cRound(g, KX.P, y0, KX.W - KX.P * 2, 64, 14, KX.soft); var parts = [["코스피", ik], ["코스닥", iq]].filter(function (p) { return p[1] && (p[1].foreign != null); }).map(function (p) { return p[0] + " 개인 " + krxEok(p[1].indiv) + " · 외국인 " + krxEok(p[1].foreign) + " · 기관 " + krxEok(p[1].inst); }); cText(g, cFit(g, parts.join("   |   "), KX.W - KX.P * 2 - 40, 19, 700), KX.W / 2, y0 + 40, 19, 700, KX.ink, "center"); y0 += 84; }
    var cols = [["외국인 " + t[1], (I.foreign || {})[t[0]] || []], ["기관 " + t[1], (I.inst || {})[t[0]] || []]], gap = 20, bw = (KX.W - KX.P * 2 - gap) / 2, bh = KX.H - 60 - y0 - 12;
    cols.forEach(function (col, i) {
      var x = KX.P + i * (bw + gap); cRound(g, x, y0, bw, bh, 20, KX.box, KX.line); g.fillStyle = t[0] === "buy" ? KX.up : KX.dn; g.fillRect(x, y0 + 20, 6, 32); cText(g, col[0], x + 22, y0 + 46, 24, 900, KX.ink);
      cText(g, "백만원", x + bw - 20, y0 + 46, 15, 600, KX.sub, "right");
      var rows = col[1].slice(0, 12), rh = Math.floor((bh - 80) / 12);
      if (!rows.length) cText(g, "자료 없음", x + bw / 2, y0 + 140, 20, 700, KX.sub, "center");
      rows.forEach(function (r, k) { var ry = y0 + 80 + k * rh + rh / 2 + 7; cText(g, String(k + 1), x + 22, ry, 17, 700, KX.sub); cText(g, cFit(g, r.name + (r.mk === "kosdaq" ? " ᴷ" : ""), bw - 220, 22, 800), x + 50, ry, 22, 800, KX.ink); cText(g, r.amt != null ? Math.round(r.amt).toLocaleString() : "-", x + bw - 20, ry, 21, 800, t[0] === "buy" ? KX.up : KX.dn, "right"); if (r.ret != null) cText(g, krxPct(r.ret, 1), x + bw - 150, ry, 15, 600, r.ret >= 0 ? KX.up : KX.dn, "right"); g.fillStyle = KX.line; g.fillRect(x + 22, ry + 12, bw - 44, 1); });
    });
    kxFoot(c, "네이버 증권 투자자별 순매매 상위 · ᴷ는 코스닥 · 개인 상위는 제공되지 않아요 · 투자 권유 아님"); out.push({ name: t[0] === "buy" ? "순매수" : "순매도", cv: c.cv });
  });
  KX.dayT = 0;
  return out;
}
/* ---------- 4) 마감 한 장 ---------- */
function krxSpark(g, sym, x, y, w, h) {
  var r = typeof nbRecent === "function" ? nbRecent() : null, d = r && r.symbols && r.symbols[sym]; if (!d || !d.c || d.c.length < 5) return false;
  var c = d.c.slice(-22), mn = Math.min.apply(null, c), mx = Math.max.apply(null, c), up = c[c.length - 1] >= c[0];
  g.beginPath(); c.forEach(function (v, i) { var px = x + i / (c.length - 1) * w, py = y + h - (mx === mn ? h / 2 : (v - mn) / (mx - mn) * h); i ? g.lineTo(px, py) : g.moveTo(px, py); });
  g.strokeStyle = up ? KX.up : KX.dn; g.lineWidth = 4; g.lineJoin = "round"; g.stroke();
  g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fillStyle = up ? "rgba(224,50,43,0.10)" : "rgba(31,95,224,0.10)"; g.fill();
  return true;
}
/* ---------- 한글 표기 — 사전(TICKER_DICT)에 있으면 그 이름, 없으면 널리 쓰는 표기만 손으로, 그 밖엔 영문 그대로(어색한 번역 금지) ---------- */
var US_SEC_KO = { "Information Technology": "IT", "Health Care": "헬스케어", "Financials": "금융", "Consumer Discretionary": "경기소비재", "Communication Services": "커뮤니케이션", "Industrials": "산업재", "Consumer Staples": "필수소비재", "Energy": "에너지", "Utilities": "유틸리티", "Real Estate": "부동산", "Materials": "소재" };
var US_KO = { AAPL: "애플", MSFT: "마이크로소프트", NVDA: "엔비디아", AMZN: "아마존", GOOGL: "알파벳", GOOG: "알파벳", META: "메타", TSLA: "테슬라", AVGO: "브로드컴", "BRK-B": "버크셔해서웨이", LLY: "일라이릴리", JPM: "JP모건", V: "비자", MA: "마스터카드", UNH: "유나이티드헬스", XOM: "엑슨모빌", JNJ: "존슨앤드존슨", PG: "P&G", COST: "코스트코", HD: "홈디포", ABBV: "애브비", WMT: "월마트", NFLX: "넷플릭스", KO: "코카콜라", PEP: "펩시코", BAC: "뱅크오브아메리카", ORCL: "오라클", CRM: "세일즈포스", CVX: "셰브론", AMD: "AMD", MRK: "머크", ADBE: "어도비", CSCO: "시스코", TMO: "서모피셔", ACN: "액센츄어", MCD: "맥도날드", LIN: "린데", ABT: "애보트", DIS: "디즈니", WFC: "웰스파고", TXN: "텍사스인스트루먼트", INTU: "인튜이트", QCOM: "퀄컴", CAT: "캐터필러", GE: "GE", AMGN: "암젠", IBM: "IBM", VZ: "버라이즌", PFE: "화이자", INTC: "인텔", NOW: "서비스나우", GS: "골드만삭스", MS: "모건스탠리", AXP: "아메리칸익스프레스", UBER: "우버", BKNG: "부킹홀딩스", SPGI: "S&P글로벌", RTX: "RTX", HON: "하니웰", LOW: "로우스", UNP: "유니온퍼시픽", NKE: "나이키", SBUX: "스타벅스", BA: "보잉", LMT: "록히드마틴", DE: "디어", PM: "필립모리스", MO: "알트리아", T: "AT&T", TMUS: "T모바일", CMCSA: "컴캐스트", PYPL: "페이팔", ADP: "ADP", BLK: "블랙록", SCHW: "찰스슈왑", C: "씨티그룹", GILD: "길리어드", ISRG: "인튜이티브서지컬", VRTX: "버텍스", REGN: "리제네론", BMY: "BMS", MDT: "메드트로닉", DHR: "다나허", SYK: "스트라이커", ELV: "엘리번스", CI: "시그나", CVS: "CVS", MU: "마이크론", AMAT: "어플라이드머티리얼즈", LRCX: "램리서치", KLAC: "KLA", ADI: "아나로그디바이스", PANW: "팔로알토", CRWD: "크라우드스트라이크", PLTR: "팔란티어", ANET: "아리스타", SNPS: "시놉시스", CDNS: "케이던스", MRVL: "마벨", DASH: "도어대시", CVNA: "카바나", ABNB: "에어비앤비", MAR: "메리어트", HLT: "힐튼", GM: "GM", F: "포드", TJX: "TJX", TGT: "타겟", DG: "달러제너럴", DLTR: "달러트리", HSY: "허쉬", MDLZ: "몬델리즈", KHC: "크래프트하인즈", GIS: "제너럴밀스", CL: "콜게이트", KMB: "킴벌리클라크", STZ: "컨스텔레이션브랜즈", "BF-B": "브라운포맨", SHW: "셔윈윌리엄스", PPG: "PPG", APD: "에어프로덕츠", ECL: "에코랩", NEM: "뉴몬트", FCX: "프리포트맥모란", NUE: "뉴코어", CRH: "CRH", MOS: "모자이크", AMCR: "암코어", COP: "코노코필립스", SLB: "슐럼버거", EOG: "EOG", OXY: "옥시덴탈", NEE: "넥스트에라", DUK: "듀크에너지", SO: "서던컴퍼니", CEG: "컨스텔레이션에너지", VST: "비스트라", PLD: "프로로지스", AMT: "아메리칸타워", EQIX: "에퀴닉스", CBRE: "CBRE", CSGP: "코스타", WY: "웨어하우저", EXR: "엑스트라스페이스", ARE: "알렉산드리아", PH: "파커하니핀", ETN: "이튼", EMR: "에머슨", GD: "제너럴다이내믹스", NOC: "노스롭그루먼", UPS: "UPS", FDX: "페덱스", DAL: "델타항공", UAL: "유나이티드항공", AAL: "아메리칸항공", HWM: "하우멧", PNR: "펜테어", CPRT: "코파트", TDG: "트랜스다임", XYL: "자일럼", FAST: "패스널", WM: "웨이스트매니지먼트", CTAS: "신타스", PAYX: "페이첵스", KKR: "KKR", BX: "블랙스톤", FDS: "팩트셋", MCO: "무디스", MSCI: "MSCI", ICE: "ICE", CME: "CME", CBOE: "Cboe", FIS: "FIS", FI: "파이서브", COF: "캐피털원", USB: "US뱅코프", PNC: "PNC", TFC: "트루이스트", AIG: "AIG", MET: "메트라이프", PRU: "푸르덴셜", TRV: "트래블러스", PGR: "프로그레시브", ALL: "올스테이트", ERIE: "에리인뎀니티", LULU: "룰루레몬", CMG: "치폴레", YUM: "얌브랜즈", EBAY: "이베이", ETSY: "엣시", EA: "EA", TTWO: "테이크투", WBD: "워너브라더스디스커버리", PARA: "파라마운트", CHTR: "차터", LUMN: "루멘", CIEN: "시에나", IDXX: "아이덱스", ZTS: "조에티스", MRNA: "모더나", BIIB: "바이오젠", HCA: "HCA", CNC: "센틴", HUM: "휴매나", DXCM: "덱스컴", EW: "에드워즈", BSX: "보스턴사이언티픽", PHM: "풀티그룹", DHI: "DR호턴", LEN: "레나", NVR: "NVR", GPN: "글로벌페이먼츠", EL: "에스티로더", NCLH: "노르웨이지안크루즈", CCL: "카니발", RCL: "로열캐리비안", LVS: "라스베이거스샌즈", WYNN: "윈리조트", MGM: "MGM", SMCI: "슈퍼마이크로", ON: "온세미", NXPI: "NXP", MCHP: "마이크로칩", TER: "테라다인", FSLR: "퍼스트솔라", ENPH: "엔페이즈" };
function usKo(name, sym) { var k = sym ? String(sym).replace(/\./g, "-") : ""; if (k && typeof BRIEF_KO !== "undefined" && BRIEF_KO[k]) return BRIEF_KO[k]; if (k && US_KO[k]) return US_KO[k]; return String(name || sym || ""); }
function usSecKo(sec) { return US_SEC_KO[sec] || sec; }
/* ---------- 미국 마감 — S&P500 유니버스(섹터 포함)로 ---------- */
function usFrame() { var F = typeof smMkFrame === "function" ? smMkFrame("us") : null; return F && F.R ? F.R : null; }
function usSectors(R, n) {
  var S = (R && R.uniStocks) || []; if (!S.length) return [];
  var by = {}; S.forEach(function (x) { if (x.ret == null || !isFinite(x.ret)) return; var k = usSecKo(x.sec || "기타"); (by[k] = by[k] || []).push(Object.assign({}, x, { name: usKo(x.name, x.sym) })); });
  var out = Object.keys(by).map(function (k) { var L = by[k].slice().sort(function (a, b) { return b.ret - a.ret; }), avg = L.reduce(function (a, x) { return a + x.ret; }, 0) / L.length, up = L.filter(function (x) { return x.ret > 0; }).length; return { name: k, items: L, n: L.length, avg: avg, up: up, score: avg * 100 + up / L.length }; }).filter(function (x) { return x.n >= 3; });
  out.sort(function (a, b) { return b.score - a.score; });
  var F = krxFull(), W = {}; ((F && F.data && F.data.sectors) || []).forEach(function (s) { W[s.name] = s; });
  out.forEach(function (s) { var w = W[s.name]; s.why = w ? w.why : ""; });
  return out.slice(0, n || 6);
}
function usPct(v) { return v == null ? "-" : (v > 0 ? "+" : "") + (v * 100).toFixed(2) + "%"; }
/* ============================================================ v12.82 관심 테마 — 매일 같은 여섯 묶음을 고정 자리로(이슈가 없어도 늘 보임) ============================================================ */
var THEMES_KR = [
  { name: "반도체", syms: ["005930.KS", "000660.KS", "042700.KS", "403870.KQ", "058470.KQ"], re: /반도체|HBM/ },
  { name: "조선", syms: ["329180.KS", "009540.KS", "042660.KS", "010140.KS", "010620.KS"], re: /조선/ },
  { name: "로봇", syms: ["454910.KS", "277810.KQ", "108490.KQ", "090360.KQ"], re: /로봇|로보/ },
  { name: "에너지 · 전력", syms: ["034020.KS", "267260.KS", "010120.KS", "298040.KS", "112610.KS"], re: /전기장비|전력|에너지|원전|변압/ },
  { name: "바이오", syms: ["207940.KS", "068270.KS", "000100.KS", "326030.KS", "196170.KQ"], re: /제약|바이오|생물|헬스/ },
  { name: "방산", syms: ["012450.KS", "064350.KS", "047810.KS", "079550.KS"], re: /방산|우주|항공/ }
];
var THEMES_US = [
  { name: "반도체", syms: ["NVDA", "AVGO", "AMD", "MU", "TSM", "ASML", "QCOM", "AMAT", "LRCX"], re: /Semiconductor/ },
  { name: "빅테크", syms: ["AAPL", "MSFT", "GOOGL", "AMZN", "META", "TSLA", "NFLX"] },
  { name: "AI 소프트 · 클라우드", syms: ["PLTR", "ORCL", "NOW", "CRM", "SNOW", "CRWD", "PANW"] },
  { name: "방산", syms: ["LMT", "RTX", "NOC", "GD", "LHX", "HWM"], re: /Aerospace|Defense/ },
  { name: "에너지 · 전력", syms: ["XOM", "CVX", "COP", "NEE", "VST", "CEG", "GEV"], re: /Energy|Utilities/ },
  { name: "바이오 · 헬스", syms: ["LLY", "UNH", "JNJ", "ABBV", "MRK", "PFE", "AMGN"], re: /Health|Pharma|Biotech/ }
];
var THEMES_COIN = [
  { name: "메이저", syms: ["BTC-USD", "ETH-USD", "XRP-USD", "BNB-USD", "SOL-USD"] },
  { name: "레이어1", syms: ["ADA-USD", "AVAX-USD", "SUI20947-USD", "TON11419-USD", "NEAR-USD", "APT21794-USD", "DOT-USD", "TRX-USD"] },
  { name: "레이어2", syms: ["ARB11841-USD", "OP-USD"] },
  { name: "디파이", syms: ["LINK-USD", "UNI7083-USD", "AAVE-USD", "ONDO-USD"] },
  { name: "AI", syms: ["RENDER-USD", "FET-USD", "TAO22974-USD"] },
  { name: "밈", syms: ["DOGE-USD", "SHIB-USD", "PEPE24478-USD"] }
];
function coinFrame() { var F = typeof smMkFrame === "function" ? smMkFrame("coin") : null; return F && F.R ? F.R : null; }
function mkFrame(mk) { return mk === "us" ? usFrame() : mk === "coin" ? coinFrame() : krFrame(); }
function themeName(sym, fallback) { var k = String(sym), n = (typeof BRIEF_KO !== "undefined" && BRIEF_KO[k]) || usKo(fallback || k, k); return String(n).replace(/\s*\(.*?\)\s*/g, "").trim() || k; }
/* 종목 하나의 오늘 숫자 — 앱 시세 → 유니버스(코스피200·S&P500) → 네이버 급등락 목록 순서로 찾는다 */
function themeStat(sym, mk) {
  var S = typeof nbStat === "function" ? nbStat(sym) : null; if (S) return { sym: sym, name: themeName(sym, S.name), ret: S.ret1, m1: S.m1, src: "app" };
  var R = mkFrame(mk), u = R && (R.uniStocks || []).filter(function (x) { return x.sym === sym; })[0]; if (u) return { sym: sym, name: themeName(sym, u.name), ret: u.ret1 != null ? u.ret1 : u.ret, m1: u.m1, src: "uni" };
  if (mk === "kr") { var K = krxData(), code = sym.replace(/\.K[SQ]$/, ""), hit = K && [].concat(K.up.kospi || [], K.up.kosdaq || [], K.down.kospi || [], K.down.kosdaq || []).filter(function (x) { return x.code === code; })[0]; if (hit && hit.ret != null) return { sym: sym, name: hit.name, ret: hit.ret / 100, src: "naver" }; }
  return null;
}
function themeRows(mk, n) {
  var T = mk === "us" ? THEMES_US : mk === "coin" ? THEMES_COIN : THEMES_KR, R = mkFrame(mk), uni = (R && R.uniStocks) || [], K = mk === "kr" ? krxData() : null;
  var F = krxFull(), W = {}; ((F && F.data && F.data.sectors) || []).forEach(function (x) { W[x.name] = x; });
  return T.map(function (t) {
    var seen = {}, items = [];
    t.syms.forEach(function (sy) { var x = themeStat(sy, mk); if (x && x.ret != null && isFinite(x.ret) && !seen[x.sym]) { seen[x.sym] = 1; items.push(x); } });
    if (t.re) {   // 업종 이름으로 더 찾기 (유니버스 · 네이버 급등)
      uni.forEach(function (u) { if (!seen[u.sym] && t.re.test(u.sec || "") && u.ret != null) { seen[u.sym] = 1; items.push({ sym: u.sym, name: themeName(u.sym, u.name), ret: u.ret, src: "uni" }); } });
      if (K) [].concat(K.up.kospi || [], K.up.kosdaq || []).forEach(function (x) { var sy = x.code + ".KS"; if (!seen[sy] && t.re.test(x.sec || "") && x.ret != null) { seen[sy] = 1; items.push({ sym: sy, name: x.name, ret: x.ret / 100, src: "naver" }); } });
    }
    items.sort(function (a, b) { return b.ret - a.ret; });
    var avg = items.length ? items.reduce(function (a, x) { return a + x.ret; }, 0) / items.length : null, up = items.filter(function (x) { return x.ret > 0; }).length;
    var w = W[t.name] || Object.keys(W).map(function (k) { return W[k]; }).filter(function (w) { return (w.names || []).some(function (nm) { return items.some(function (x) { return x.name === nm; }); }); })[0];
    return { name: t.name, items: items.slice(0, n || 3), all: items, avg: avg, up: up, n: items.length, why: w ? w.why : "" };
  });
}
/* 관심 테마 격자 3×2 — 상자마다 평균 · 종목 3개 · (이유) */
function kxThemeGrid(c, rows, y, hTotal, per) {
  var g = c.g, gap = 16, cols = 3, bw = (KX.W - KX.P * 2 - gap * 2) / cols, bh = Math.floor((hTotal - gap) / 2);
  var mx = 0.01; rows.forEach(function (t) { t.items.slice(0, per || 4).forEach(function (it) { mx = Math.max(mx, Math.abs(it.ret)); }); });   // 막대 길이 기준(격자 전체 공통)
  rows.forEach(function (t, i) {
    var x = KX.P + (i % cols) * (bw + gap), yy = y + Math.floor(i / cols) * (bh + gap), col = t.avg == null ? KX.sub : t.avg >= 0 ? KX.up : KX.dn;
    cRound(g, x, yy, bw, bh, 18, KX.box, KX.line);
    // 머리: 테마 이름 + 평균(색 띠) — 평균이 클수록 띠가 진해진다
    var hdr = t.avg == null ? "#8d939d" : t.avg >= 0 ? (Math.abs(t.avg) >= 0.02 ? "#c7241e" : "#e0322b") : (Math.abs(t.avg) >= 0.02 ? "#174bb8" : "#1f5fe0");
    cRound(g, x, yy, bw, 54, 18, hdr); g.fillStyle = hdr; g.fillRect(x, yy + 30, bw, 24);
    cText(g, cFit(g, t.name, bw - 120, 20, 900), x + 16, yy + 36, 20, 900, "#fff"); cText(g, t.avg == null ? "-" : usPct(t.avg), x + bw - 16, yy + 36, 20, 900, "#fff", "right");
    cText(g, t.n ? t.up + "/" + t.n + " 상승" : "자료 없음", x + 16, yy + 74, 13, 700, KX.sub);
    var y2 = yy + 84; if (t.why) y2 = cWrap(g, t.why, x + 14, y2 + 4, bw - 28, 13, 600, KX.sub, 17, 2) + 2;
    var L = t.items.slice(0, per || 4), rh = Math.min(66, Math.floor((yy + bh - 10 - y2) / Math.max(1, L.length))), barW = bw - 32;
    if (!L.length) cText(g, "시세 없음", x + bw / 2, y2 + 40, 15, 600, KX.sub, "center");
    L.forEach(function (it, k) {
      var ry = y2 + k * rh, up = it.ret >= 0, w = Math.max(6, Math.round(barW * Math.min(1, Math.abs(it.ret) / mx)));
      cText(g, cFit(g, it.name, bw - 120, 17, 800), x + 16, ry + 20, 17, 800, KX.ink); cText(g, usPct(it.ret), x + bw - 16, ry + 20, 16, 900, up ? KX.up : KX.dn, "right");
      cRound(g, x + 16, ry + 28, barW, 8, 4, "#eef0f4"); cRound(g, x + 16, ry + 28, w, 8, 4, up ? "rgba(224,50,43,.80)" : "rgba(31,95,224,.80)");
    });
  });
  return y + bh * 2 + gap;
}
/* 급등·급락·거래대금 급증 — 알약(칩)으로 (자리 남을 때만) */
function kxMoverStrip(c, R, y, nameFn) {
  var g = c.g, mv = R && R.movers || { up: [], down: [] }, hv = (R && R.hotVol) || [], h = KX.H - 60 - y - 8; if (h < 56 || !(mv.up.length || mv.down.length || hv.length)) return y;
  var nm = function (r) { return (nameFn || function (r) { return typeof briefName === "function" ? briefName(r) : r.sym; })(r); };
  var rowsN = h >= 128 ? 3 : h >= 92 ? 2 : 1, rh = Math.min(40, Math.floor(h / rowsN)), sets = [["급등", mv.up, "#fcefef", KX.up, function (r) { return usPct(r.ret); }], ["급락", mv.down, "#e9eefb", KX.dn, function (r) { return usPct(r.ret); }], ["거래대금", hv, "#f3efe6", "#7a5520", function (r) { return r.amtX ? r.amtX.toFixed(1) + "배" : usPct(r.ret); }]].filter(function (s) { return s[1].length; }).slice(0, rowsN);
  sets.forEach(function (sset, i) {
    var yy = y + i * rh, x = KX.P; cText(g, sset[0], x, yy + rh / 2 + 5, 14, 900, sset[3]); x += 64;
    sset[1].slice(0, 6).forEach(function (r) { var label = nm(r) + " " + sset[4](r), w = cW(g, label, 14, 700) + 22; if (x + w > KX.W - KX.P) return; cRound(g, x, yy + 4, w, rh - 8, (rh - 8) / 2, sset[2]); cText(g, label, x + 11, yy + rh / 2 + 5, 14, 700, sset[3]); x += w + 8; });
  });
  return y + rowsN * rh;
}
/* ---------- 마감 한 장 (국내·미국 공통 뼈대): 시장 마감 → 관심 테마 6 → 급등·급락 한 줄 ---------- */
function closeDeck(mk) {
  var isUS = mk === "us", isCoin = mk === "coin", R = mkFrame(mk), K = mk === "kr" ? krxData() : null;
  if (!R && !K) throw new Error(({ kr: "국내", us: "미국", coin: "코인" })[mk] + " 시장 데이터를 아직 준비하는 중이에요");
  var c = kxNew(isCoin ? "오늘의 간단 시황 — 코인" : isUS ? "오늘의 간단 시황 — 미국" : "오늘의 간단 시황", isCoin ? "비트코인 · 이더리움 · 리플" : isUS ? "S&P500 · 나스닥 · 다우" : "코스피 · 코스닥", 1, 1, isCoin ? "코인 9시 마감" : isUS ? "미국 마감" : "국내 마감"), g = c.g, y = c.y, st = function (s) { return typeof nbStat === "function" ? nbStat(s) : null; }, gap = 16;
  /* v17.00 글씨를 키우고 칸을 줄였다: 지수(흐름 + 수급) → 관심 테마 6 × 3종목 → 급등·급락 3 */
  var boxes = isCoin ? [["비트코인", "BTC-USD"], ["이더리움", "ETH-USD"], ["리플", "XRP-USD"]] : isUS ? [["S&P500", "^GSPC"], ["나스닥", "^IXIC"], ["다우", "^DJI"]] : [["코스피", "^KS11", K && K.index && K.index.kospi], ["코스닥", "^KQ11", K && K.index && K.index.kosdaq]], nB = boxes.length, bw = (KX.W - KX.P * 2 - gap * (nB - 1)) / nB, bh = 282;
  boxes.forEach(function (b, i) {
    var x = KX.P + i * (bw + gap), S = st(b[1]), ix = b[2] || {}, close = ix.close != null ? ix.close : S ? S.last : null, ret = ix.ret != null ? ix.ret / 100 : S ? S.ret1 : null, col = ret == null ? KX.sub : ret >= 0 ? KX.up : KX.dn;
    cRound(g, x, y, bw, bh, 14, KX.box); cText(g, b[0], x + 22, y + 42, 27, 700, KX.ink); if (ret != null) ulText(g, usPct(ret), x + bw - 22, y + 44, nB > 2 ? 32 : 40, 800, col, "right");
    if (close != null) ulTxt(g, (isCoin ? "$" : "") + close.toLocaleString(undefined, { maximumFractionDigits: 2 }), x + 22, y + 98, bw - 44, nB > 2 ? 44 : 54, 800, KX.ink);
    if (!krxSpark(g, b[1], x + 22, y + 116, bw - 44, 76)) cText(g, "흐름 자료 없음", x + 22, y + 160, 22, 500, KX.sub);
    var l1 = S ? (nB > 2 ? "1년 " + cPct(S.y1, 0) + " · 고점 " + cPct(S.vsHi, 0) : "1개월 " + cPct(S.m1, 1) + " · 1년 " + cPct(S.y1, 0) + " · 고점 대비 " + cPct(S.vsHi, 0)) : "", l2 = "";
    if (ix.foreign != null) l2 = "외국인 " + krxEok(ix.foreign) + " · 기관 " + krxEok(ix.inst); else if (ix.up != null) l2 = "상승 " + ix.up + " · 하락 " + ix.down; else if (S) l2 = "20일선 " + (S.above20 ? "위" : "아래") + " · 200일선 " + (S.above200 == null ? "-" : S.above200 ? "위" : "아래");
    ulTxt(g, l1, x + 22, y + 226, bw - 44, 23, 500, KX.sub); ulTxt(g, l2, x + 22, y + 260, bw - 44, 23, 600, KX.ink);
  });
  y += bh + 40;
  var tag = [], vix = st("^VIX"), krw = st("KRW=X"); if (R && R.temp && R.temp.total) tag.push("오른 종목 " + Math.round(R.temp.upPct * 100) + "%"); if (krw) tag.push("원/달러 " + Math.round(krw.last).toLocaleString()); if (vix) tag.push("공포지수 " + vix.last.toFixed(1));
  cText(g, "관심 테마", KX.P, y, 28, 800, KX.ink); if (tag.length) ulTxt(g, tag.join(" · "), KX.W - KX.P, y, KX.W - KX.P * 2 - 170, 24, 600, KX.sub, "right"); y += 18;
  var mv = R && R.movers || { up: [], down: [] }, hasMv = mv.up.length || mv.down.length, stripH = hasMv ? 172 : 0, rows = themeRows(mk, 3).slice(0, 6), rn = Math.ceil(rows.length / 2) || 1, gh = Math.min(300, Math.floor((KX.H - 62 - stripH - y) / rn) - 12), cg = 44, tw = (KX.W - KX.P * 2 - cg) / 2;
  rows.forEach(function (t, i) {
    var x = KX.P + (i % 2) * (tw + cg), yy = y + Math.floor(i / 2) * (gh + 12), L = (t.items || t.all || []).slice(0, 3), rh = Math.min(50, (gh - 60) / 3); g.fillStyle = KX.ink; g.fillRect(x, yy, tw, 3);
    ulTxt(g, t.name, x, yy + 42, tw * 0.62, 28, 800, KX.ink); if (t.avg != null) ulText(g, usPct(t.avg), x + tw, yy + 42, 28, 800, t.avg >= 0 ? KX.up : KX.dn, "right");
    if (!L.length) cText(g, "시세 없음", x, yy + 60 + rh * 0.66, 24, 500, KX.sub);
    L.forEach(function (it, n) { var ry = yy + 56 + n * rh + rh * 0.68; ulTxt(g, it.name, x, ry, tw - 130, 25, 500, KX.ink); cText(g, usPct(it.ret), x + tw, ry, 25, 600, it.ret >= 0 ? KX.up : KX.dn, "right"); });
  });
  if (hasMv) {
    var my = KX.H - 62 - stripH + 6, nm = isUS ? function (r) { return usKo(typeof briefName === "function" ? briefName(r) : r.sym, r.sym); } : function (r) { return briefName(r); };
    [["많이 오른 종목", mv.up, KX.up], ["많이 내린 종목", mv.down, KX.dn]].forEach(function (b, i) { var tw = (KX.W - KX.P * 2 - gap) / 2, x = KX.P + i * (tw + gap); cRound(g, x, my, tw, stripH - 14, 12, KX.box); cText(g, b[0], x + 18, my + 34, 23, 700, b[2]); b[1].slice(0, 3).forEach(function (s, n) { var ry = my + 70 + n * 34; ulTxt(g, nm(s), x + 18, ry, tw - 150, 24, 500, KX.ink); cText(g, usPct(s.ret), x + tw - 18, ry, 24, 700, b[2], "right"); }); });
  }
  kxFoot(c, isCoin ? "야후 파이낸스 · 한국시간 오전 9시 마감 기준 · 투자 권유 아님" : isUS ? "야후 파이낸스 종가 · S&P500 전 종목 폭 · 본 자료는 주가에 대한 판단이나 투자 권유를 포함하지 않습니다" : "네이버 증권 · 야후 파이낸스 종가 · 본 자료는 주가에 대한 판단이나 투자 권유를 포함하지 않습니다");
  return [{ name: isCoin ? "코인마감" : isUS ? "미국마감" : "마감한장", cv: c.cv }];
}
/* ---------- 주요 섹터 (국내·미국 공통): 1장 = 관심 테마 6(종목 5) · 2장 = 큰 업종 6(종목 수 기준) ---------- */
function sectorDeck(mk) {
  var isUS = mk === "us", isCoin = mk === "coin", R = mkFrame(mk), K = mk === "kr" ? krxData() : null;
  if (!R && !K) throw new Error(({ kr: "국내", us: "미국", coin: "코인" })[mk] + " 시장 데이터를 아직 준비하는 중이에요");
  var idx = R ? (R.indexRow || []).slice(0, 3).map(function (x) { return x.name + " " + usPct(x.ret); }).join(" · ") : "", out = [];
  var draw = function (title, sub, rows, page, total, per) {
    var c = kxNew(title, sub, page, total, isUS ? "미국 마감" : "국내 마감"), g = c.g, cols = 2, gap = 18, bw = (KX.W - KX.P * 2 - gap) / cols, bh = Math.floor((KX.H - 60 - c.y - 10 - gap * 2) / 3);
    rows.slice(0, 6).forEach(function (s, i) {
      var x = KX.P + (i % cols) * (bw + gap), y = c.y + Math.floor(i / cols) * (bh + gap), col = s.avg == null ? KX.sub : s.avg >= 0 ? KX.up : KX.dn; cRound(g, x, y, bw, bh, 20, KX.box, KX.line);
      ulTxt(g, s.name, x + 22, y + 48, bw * 0.55, 29, 800, KX.ink); if (s.avg != null) { ulText(g, usPct(s.avg), x + bw - 22, y + 46, 29, 800, col, "right"); cText(g, s.n + "개 중 " + s.up + "개 상승", x + bw - 22, y + 74, 19, 500, KX.sub, "right"); }
      var yy = y + 84; if (s.why) yy = cWrap(g, s.why, x + 22, yy + 12, bw - 44, 21, 500, KX.sub, 27, 2) - 8;
      var L = s.items.slice(0, per), rh = Math.min(60, Math.floor((y + bh - 16 - yy) / Math.max(1, L.length))), fs = rh >= 52 ? 24 : 21;
      if (!L.length) cText(g, "시세 없음", x + 22, yy + 50, 24, 500, KX.sub);
      L.forEach(function (it, k) { var ry = yy + k * rh + rh / 2 + 8; cText(g, cFit(g, it.name, bw - 200, fs, 800), x + 20, ry, fs, 800, KX.ink); cText(g, usPct(it.ret), x + bw - 20, ry, fs, 900, it.ret >= 0 ? KX.up : KX.dn, "right"); g.fillStyle = KX.line; g.fillRect(x + 20, ry + 14, bw - 40, 1); });
    });
    kxFoot(c, isUS ? "S&P500 전 종목 · 야후 파이낸스 종가 · 섹터는 GICS · 투자 권유 아님" : "코스피200 유니버스 · 네이버 급등 상위 · 업종은 거래소·네이버 분류 · 투자 권유 아님"); return c.cv;
  };
  var T = themeRows(mk, 5).map(function (t) { return { name: t.name, items: t.all, avg: t.avg, up: t.up, n: t.n, why: t.why }; });
  var big = !isCoin && R && (R.uniStocks || []).length ? usSectors(R, 40).sort(function (a, b) { return b.n - a.n; }).slice(0, 6) : [];
  var total = big.length ? 2 : 1;
  out.push({ name: "관심테마", cv: draw(isCoin ? "코인 관심 테마" : isUS ? "미국 관심 테마" : "오늘의 관심 테마", idx || "매일 같은 여섯 묶음", T, 1, total, 5) });
  if (big.length) out.push({ name: "큰업종", cv: draw(isUS ? "미국 큰 업종 — S&P500" : "국내 큰 업종 — 코스피200", "종목 수가 많은 업종 순 · 상위 5종목", big, 2, total, 5) });
  return out;
}
function krxCloseDeck() { return closeDeck("kr"); }
function usCloseDeck() { return closeDeck("us"); }
function krxSectorDeck() { return sectorDeck("kr"); }
function usSectorDeck() { return sectorDeck("us"); }
/* ---------- 연구노트 목록·실행에 끼워 넣기 ---------- */
/* v12.86 시장별로 따로 있던 주제를 하나로 — 고른 시장(카드 작업대 · 즐겨찾기)대로. 전체 = 국내 + 미국 */
function deckMk() { var m = (typeof MK !== "undefined" && MK.mk) || (typeof smMk === "function" ? smMk() : "all"); return m || "all"; }
function closeAny() { var m = deckMk(); if (m === "all") { var out = []; ["kr", "us"].forEach(function (x) { try { out = out.concat(closeDeck(x)); } catch (e) {} }); if (!out.length) throw new Error("국내·미국 시장 데이터를 아직 준비하는 중이에요"); return out; } return closeDeck(m); }
function sectorAny() { var m = deckMk(); if (m === "all") { var out = []; ["kr", "us"].forEach(function (x) { try { out = out.concat(sectorDeck(x)); } catch (e) {} }); if (!out.length) throw new Error("국내·미국 시장 데이터를 아직 준비하는 중이에요"); return out; } return sectorDeck(m); }
/* v17.00 두 장 이상인 묶음엔 표지와 마무리를 — 표지 문장은 그 묶음의 실제 숫자로 */
function kxWrap(key, fn) {
  var o = null, day = cDate(KX.dayT || Date.now());
  try {
    if (key === "kr-news") { var N = krxNewsList(); if (N.length > 4) o = { small: cDate(Date.now()) + " 주요 뉴스", hook: ["오늘 시장을 움직인", "[[뉴스 " + N.length + "개]]"], sub: N.slice(0, 4).map(function (x) { return x.title; }), ask: "가장 중요하다고 보는 뉴스는 뭔가요?" }; }
    if (key === "kr-flow") { var K = KRX.data || krxCached(), I = K && K.investor || {}, f = I.foreign && I.foreign.buy && I.foreign.buy[0], i = I.inst && I.inst.buy && I.inst.buy[0]; if (f) o = { small: "외국인 · 기관 수급", hook: ["외국인이 가장 많이 산 건", "[[" + f.name + "]]"], sub: i ? (i.name === f.name ? "기관도 같은 종목을 가장 많이 샀어요" : "기관이 가장 많이 산 건 " + i.name) : "", ask: "외국인과 기관, 누구를 더 참고하세요?" }; }
    if (key === "sector" || key === "kr-sector" || key === "us-sector") o = { small: day + " 관심 테마", hook: ["오늘 돈이 몰린 [[테마]]는", "어디였을까?"], sub: "테마마다 많이 오른 종목과 큰 업종의 흐름을 나란히 놓았어요", ask: "지금 가장 관심 가는 테마는 어디인가요?" };
  } catch (e) { o = null; }
  return ulDeckWrap(fn, o);
}
var KRX_DECKS = [
  { key: "close", t: "🏁 오늘의 간단 시황 — 마감 한 장", d: "고른 시장(국내 · 미국 · 코인 · 전체=국내+미국) 지수 · 20일 흐름 · 관심 테마 6 × 4종목 막대 · 급등·급락·거래대금 알약", fn: closeAny, need: "any" },
  { key: "sector", t: "🧭 오늘의 관심 테마 · 큰 업종", d: "고른 시장 1장 관심 테마 6(각 5종목) · 2장 종목 수 많은 업종 6(국내 코스피200 / 미국 GICS)", fn: sectorAny, need: "any" },
  { key: "kr-flow", t: "💰 주체별 수급 — 외국인·기관 순매수·순매도", d: "외국인·기관 순매수/순매도 상위 12 · 지수 수급(개인·외국인·기관) · 국내만", fn: krxFlowDeck, need: "kr" },
  { key: "kr-news", t: "📰 오늘의 주요 뉴스 — 핵심만 12 · 16개", d: "오늘 브리핑(직접 질문)의 news 12 또는 16개(분류별로 묶어 번호) + 핵심 포인트 5 · 여러 장 또는 한 장(3×4 · 4×4)", fn: krxNewsDeck, need: "daily" }
];
var KRX_ALIAS = { "kr-close": function () { return closeDeck("kr"); }, "us-close": function () { return closeDeck("us"); }, "kr-sector": function () { return sectorDeck("kr"); }, "us-sector": function () { return sectorDeck("us"); } };   // 예전 주소(편성·즐겨찾기)도 계속 동작
(function () {
  if (typeof storyDecks !== "function") return;
  var d0 = storyDecks; storyDecks = function () { var out = d0.apply(this, arguments); var F = krxFull(), hasNews = !!(F && F.data && (F.data.news || []).length), K = KRX.data || krxCached(); var hasInv = !!(K && K.investor && K.investor.foreign && K.investor.foreign.buy && K.investor.foreign.buy.length), j = 0; KRX_DECKS.forEach(function (x) { if (x.key === "kr-flow" && K && !hasInv) return;   /* v12.82 네이버가 수급을 안 주는 날은 목록에서 뺀다 */ out.splice(1 + (j++), 0, { key: x.key, t: x.t, d: x.d, now: true, ready: x.key === "kr-flow" ? hasInv : x.need === "any" ? !!(K || krFrame() || usFrame()) : x.need === "kr" ? !!(K || krFrame()) : hasNews, group: "마감 · 테마" }); }); return out; };
  var r0 = storyReady; storyReady = function (kind) { if (/^(kr|us)-|^(close|sector)$/.test(kind)) { var x = KRX_DECKS.filter(function (d) { return d.key === kind; })[0]; if (!x) return !!(KRX.data || krxCached() || krFrame() || usFrame()); if (x.need === "daily") return !!(krxFull() && (krxFull().data.news || []).length); if (x.key === "kr-flow") return !!(KRX.data || krxCached()); var m = deckMk(); return m === "all" ? !!(krFrame() || usFrame() || KRX.data || krxCached()) : m === "kr" ? !!(KRX.data || krxCached() || krFrame()) : !!mkFrame(m); } return r0.apply(this, arguments); };
  var p0 = storyPrepare; storyPrepare = function (key) { if (/^(kr|us)-|^(close|sector)$/.test(key)) { var m = deckMk(), wantKr = /^kr-/.test(key) || ((key === "close" || key === "sector") && (m === "kr" || m === "all")), wantUs = /^us-/.test(key) || ((key === "close" || key === "sector") && (m === "us" || m === "all")); var ps = [wantKr ? krxLoad(false).catch(function (e) { console.warn("kr", e); return null; }) : null, wantKr && typeof dlUniLoad === "function" ? dlUniLoad("kr").catch(function () { return null; }) : null, wantUs && typeof dlUniLoad === "function" ? dlUniLoad("us").catch(function () { return null; }) : null]; if (typeof nbRecent === "function" && !nbRecent() && typeof fetchRecent === "function") ps.push(Promise.resolve(typeof dataReady === "function" ? dataReady() : null).then(function () { return fetchRecent(); }).then(function (r) { if (r && typeof briefState !== "undefined" && !briefState.recent) briefState.recent = r; }).catch(function () {})); return Promise.all(ps); } return p0.apply(this, arguments); };
  var c0 = storyCards; storyCards = function (key) { var x = KRX_DECKS.filter(function (d) { return d.key === key; })[0]; if (x) return kxWrap(key, x.fn); if (KRX_ALIAS[key]) return kxWrap(key, KRX_ALIAS[key]); return c0.apply(this, arguments); };
  if (typeof hubTitleOf === "function") { var t0 = hubTitleOf; hubTitleOf = function (ctx) { var x = KRX_DECKS.filter(function (d) { return "story:" + d.key === ctx; })[0]; return x ? x.t.replace(/^\S+\s/, "") : t0.apply(this, arguments); }; }
})();
/* 오늘 브리핑 프롬프트에 '국내 급등 상위(업종)'를 넣어 sectors.why 를 쓰게 한다 */
(function () { if (typeof smDailyInput !== "function") return; var i0 = smDailyInput; smDailyInput = function () { var s = i0.apply(this, arguments); try { var K = KRX.data || krxCached(); if (K) { var S = krxSectors(K, 8); if (S.length) s += "\n\n[국내 급등 상위 — 업종별 · 네이버] 업종 | 종목(등락률)\n" + S.map(function (x) { return "- " + x.name + " | " + x.items.slice(0, 5).map(function (it) { return it.name + "(" + krxPct(it.ret, 1) + ")"; }).join(", "); }).join("\n"); var I = K.investor || {}; var top = function (a, b) { return ((I[a] || {})[b] || []).slice(0, 5).map(function (r) { return r.name; }).join(", "); }; if (top("foreign", "buy")) s += "\n[수급 — 네이버] 외국인 순매수 상위: " + top("foreign", "buy") + " / 기관 순매수 상위: " + top("inst", "buy") + " / 외국인 순매도 상위: " + top("foreign", "sell"); } } catch (e) {} return s; }; })();
/* 오늘 브리핑 결과에 news · points · sectors 를 남긴다 (smDailyApply 는 data 에 여섯 가지만 담는다) */
(function () { if (typeof smDailyApply !== "function") return; var a0 = smDailyApply; smDailyApply = function (j, input) { var r = a0.apply(this, arguments); try { var D = j && j.data || {}, F = SM_DAILY.full; if (F && F.data) { F.data.news = D.news || []; F.data.points = D.points || []; F.data.sectors = D.sectors || []; localStorage.setItem("sm.dailyFull", JSON.stringify(Object.assign({}, F, { raw: "" }))); } } catch (e) {} return r; }; })();
/* 작업실 ① 데이터 확인에 '국내 마감 자료' 줄 */
(function () {
  if (typeof renderOps !== "function") return;
  var r0 = renderOps; renderOps = function () {
    var r = r0.apply(this, arguments);
    try {
      var step = document.querySelector('#opsBody .opsStep[data-step="data"] .opsStepBody'); if (!step || step.querySelector(".krxLine")) return r;
      var K = KRX.data || krxCached(), d = document.createElement("div"); var why = K ? krxWhy(K) : ""; d.className = "opsMk krxLine " + (K ? (why || (K.miss && K.miss.length) ? "warn" : "ok") : "");
      var n = K ? ((K.up.kospi || []).length + (K.up.kosdaq || []).length) : 0, inv = K && K.investor && K.investor.foreign && K.investor.foreign.buy ? K.investor.foreign.buy.length : 0, ix = K && K.index && K.index.kospi && (K.index.kospi.foreign != null || K.index.kospi.up != null);
      d.innerHTML = '<b>마감 자료</b><span>' + (K ? new Date(K.at).toTimeString().slice(0, 5) + " · 급등 " + n + " · 수급 " + inv + " · 지수 " + (ix ? "✓" : "✗") : "아직 안 받음") + '</span><em>' + (why ? escapeHtml(why) + ' — 카드엔 앱 종가만 써요' : K && K.miss && K.miss.length ? '못 읽음 ' + K.miss.length + '칸' : K ? '정상' : '') + ' <button class="opsLink" data-krx>' + (K ? "다시 받기" : "받기") + '</button></em>';
      step.appendChild(d); d.querySelector("[data-krx]").onclick = function (ev) { ev.stopPropagation(); this.textContent = "받는 중…"; krxLoad(true).then(function (j) { smToast("국내 마감 자료 " + (j.miss && j.miss.length ? "일부만 " : "") + "받았어요" + (j.miss && j.miss.length ? " — " + j.miss.join(" / ") : "")); renderOps(); }).catch(function (e) { smToast("마감 자료 실패: " + e.message, "bad"); renderOps(); }); };
      if (K && K.miss && K.miss.length) { var m = document.createElement("div"); m.className = "opsMuted"; m.style.fontSize = "11.5px"; m.textContent = "못 읽은 칸: " + K.miss.join(" / "); step.appendChild(m); }
    } catch (e) { console.warn("krx ops", e); }
    return r;
  };
})();
/* 운영자면 하루 한 번 자동으로 받아 둔다 (장 마감 후) */
(function () { var tries = 0, go = function () { if (typeof isOwner === "function" && isOwner()) { var h = new Date(Date.now() + 9 * 3600e3).getUTCHours(); if (!krxCached() && h >= 16) krxLoad(false).catch(function () {}); return; } if (++tries < 10) setTimeout(go, 1500); }; setTimeout(go, 4000); })();

/* v12.85 '한 장 · 핵심 요약' — 뉴스는 격자 한 장, 마감 한 장은 그대로 */
(function () {
  if (typeof hubOneMake !== "function") return;
  var o0 = hubOneMake; hubOneMake = function (ctx) {
    if (ctx === "story:kr-news") return Promise.resolve(function () { return krxNewsOne(); });
    if (ctx === "story:kr-close" || ctx === "story:us-close" || ctx === "story:close") { var mk = ctx === "story:us-close" ? "us" : ctx === "story:kr-close" ? "kr" : deckMk(); if (mk === "all") mk = "kr"; return Promise.resolve(storyPrepare(ctx.slice(6))).then(function () { return function () { return closeDeck(mk)[0].cv; }; }); }
    return o0.apply(this, arguments);
  };
})();

/* v12.88 '오늘의 국장 · 새벽의 미장' 막대형 한 장 — 직접 쓰기의 마감 브리핑 양식을 카드 작업대 주제로도 */
(function () {
  if (typeof hubTopics === "function") { var t0 = hubTopics; hubTopics = function () { var T = t0.apply(this, arguments); try { if (!T.some(function (x) { return x.ctx === "mkbar"; })) T.splice(1, 0, { ctx: "mkbar", g: "오늘 시장", t: "📈 오늘의 국장 · 새벽의 미장 — 막대형 한 장", d: "지수 2줄 → 오늘 가장 크게 움직인 종목 막대 → 그 밖의 관심 종목 타일 → 시장 폭 띠 (고른 시장: 국내=오늘의 국장 · 미국=새벽의 미장 · 코인)", multi: function (b) { hubOne("mkbar", b); }, score: function () { return { s: 7, why: "매일 올리는 마감 한 장" }; } }); } catch (e) {} return T; }; }
  if (typeof hubOneMake === "function") { var o0 = hubOneMake; hubOneMake = function (ctx) { if (ctx === "mkbar") { var mk = deckMk(); return Promise.resolve((mk === "kr" || mk === "us") && typeof dlUniLoad === "function" ? dlUniLoad(mk).then(function () { if (typeof TPL_RC !== "undefined") Object.keys(TPL_RC).forEach(function (k) { delete TPL_RC[k]; }); }).catch(function () {}) : null).then(function () { return typeof tplPrep === "function" ? tplPrep("market", mk) : null; }).then(function () { return function () { var cv = tplBuild("market", "bar", mk); if (!cv) throw new Error("전체 시장 숫자가 아직 맞지 않아 만들지 않았어요"); return cv; }; }); } return o0.apply(this, arguments); }; }
  if (typeof hubTitleOf === "function") { var h0 = hubTitleOf; hubTitleOf = function (ctx) { if (ctx === "mkbar") { var m = deckMk(); return m === "us" ? "새벽의 미장" : m === "coin" ? "오늘의 코인" : m === "kr" ? "오늘의 국장" : "오늘의 시장"; } return h0.apply(this, arguments); }; }
})();
