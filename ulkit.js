/* ============================================================ v17.00 우상향연구소 카드 디자인 시스템 (ulkit)
   모든 카드 묶음(연구노트·데이터 주제 nb/hub · 브리핑/채널/정기 c · 데일리 dl · 마감 kx · 양식 tpl · 종목 cx)이 같은 얼굴을 쓰게 하는 한 곳.
   원칙
     1. 표지는 먹색 전면 — 큰 질문 + 그 묶음의 '실제 숫자'로 그린 그림(막대·선). 장식용 가짜 그래프는 쓰지 않는다.
     2. 안쪽은 흰 바탕 — 결론 한 문장(크게) → 근거 하나(크게) → 출처. 본문 글씨는 24px 아래로 내려가지 않는다(출처만 20px).
     3. 강조는 금색 형광펜 하나. 오름 = 빨강, 내림 = 파랑은 숫자에만 쓴다.
     4. 진행 표시는 '올라가는 계단' — 넘길수록 한 칸씩 올라간다(우상향).
   그리는 순서: nbNew → nbTop(결론) → nbBody(근거 제목) → 그림 → nbFoot. nbFoot 에서 남은 자리를 재서 결론을 키우고 근거를 내려 빈 칸을 없앤다.
   ============================================================ */
var UL = {
  P: 64, TOP: 104,
  C: { paper: "#ffffff", ink: "#0f1216", ink2: "#2b3038", sub: "#59606c", mute: "#8d939d", line: "#e4e5e8", panel: "#f3f4f6", gold: "#efb93c", goldDeep: "#80590a", goldSoft: "#fdf1d3",
       onInk: "#ffffff", onInk2: "#b7bcc6", onInk3: "#7f8693", inkLine: "#2b303a", inkPanel: "#1a1e25", up: "#e0322b", down: "#1f5fe0", upSoft: "#fdebea", downSoft: "#e8effd", upOnInk: "#ff6a5f", downOnInk: "#6fa0ff", ok: "#1a7f4b" },
  cover: null, log: [], heads: [], rowBuf: [], pgOff: 0, totAdd: 0
};
/* ---------- 글자 ---------- */
function ulTight(g, size) { if ("letterSpacing" in g) g.letterSpacing = size >= 40 ? (-size * 0.025).toFixed(2) + "px" : "0px"; }
function ulW(g, s, size, weight) { cFont(g, size, weight); ulTight(g, size); var w = g.measureText(s).width; if ("letterSpacing" in g) g.letterSpacing = "0px"; return w; }
function ulText(g, s, x, y, size, weight, color, align) { ulTight(g, size); cText(g, s, x, y, size, weight, color, align); if ("letterSpacing" in g) g.letterSpacing = "0px"; }
function ulTxt(g, s, x, y, maxW, size, weight, color, align) { s = String(s); while (size > 18 && ulW(g, s, size, weight) > maxW) size -= 1; ulText(g, s, x, y, size, weight, color, align); return size; }
/* 낱말 단위 줄바꿈 + 줄 길이 고르게(마지막 줄에 한 글자만 남지 않게) · [[강조]]가 줄을 넘어가도 이어진다 */
function ulLines(g, s, maxW, size, weight) {
  s = String(s == null ? "" : s).trim(); if (!s) return [];
  var words = s.replace(/ ([·—–→|\/])(?= )/g, "\u00a0$1").split(/[ \t\n]+/), W = words.map(function (w) { return ulW(g, cPlain(w), size, weight); }), sp = ulW(g, " ", size, weight);
  function fill(mw) { var out = [], line = [], lw = 0; words.forEach(function (w, i) { var t = line.length ? lw + sp + W[i] : W[i]; if (t > mw && line.length) { out.push(line.join(" ")); line = [w]; lw = W[i]; } else { line.push(w); lw = t; } }); if (line.length) out.push(line.join(" ")); return out.map(function (l) { return l.replace(/\u00a0[·|]$/, "").replace(/\u00a0/g, " "); }); }
  var base = fill(maxW), n = base.length, best = base;
  if (n > 1 && n < 6) { var lo = maxW * 0.45, hi = maxW; for (var k = 0; k < 9; k++) { var mid = (lo + hi) / 2, t = fill(mid); if (t.length <= n && t.every(function (l) { return ulW(g, cPlain(l), size, weight) <= maxW; })) { best = t; hi = mid; } else lo = mid; } }
  var open = false;
  return best.map(function (l) { var pre = open ? "[[" : "", a = (l.match(/\[\[/g) || []).length, b = (l.match(/\]\]/g) || []).length; open = (open ? 1 : 0) + a - b > 0; return pre + l + (open ? "]]" : ""); });
}
/* 강조 글자: 밝은 바탕은 금색 형광펜(먹 글씨), 먹 바탕은 금색 글씨 */
function ulRich(g, s, x, y, size, weight, color, dark, align) {
  var parts = String(s).split(/\[\[|\]\]/), tw = 0, ws = parts.map(function (p) { var w = p ? ulW(g, p, size, weight) : 0; tw += w; return w; }), cx = align === "center" ? x - tw / 2 : x;
  parts.forEach(function (p, i) {
    if (!p) return;
    if (i % 2 && !dark) { var lead = p.length - p.replace(/^\s+/, "").length, lw = lead ? ulW(g, p.slice(0, lead), size, weight) : 0; g.fillStyle = UL.C.gold; g.globalAlpha = 0.62; g.fillRect(cx + lw - size * 0.05, y - size * 0.27, ws[i] - lw + size * 0.1, size * 0.4); g.globalAlpha = 1; }
    ulText(g, p, cx, y, size, weight, i % 2 && dark ? UL.C.gold : color || UL.C.ink); cx += ws[i];
  });
  return tw;
}
/* 여러 문장(배열)을 가장 큰 글씨로 채우기 → {size, lines, lh} */
function ulFit(g, arr, maxW, maxH, max, min, weight, lhk) {
  var size = max, L; lhk = lhk || 1.24;
  for (; size >= min; size -= 2) { L = []; arr.forEach(function (t) { L = L.concat(ulLines(g, t, maxW, size, weight)); }); if (L.length * size * lhk <= maxH && L.every(function (l) { return ulW(g, cPlain(l), size, weight) <= maxW + 1; })) break; }
  if (size < min) size = min;
  return { size: size, lines: L, lh: size * lhk };
}
function ulNum(s) { var t = String(s == null ? "" : s).replace(/,/g, "").replace(/[−–]/g, "-").trim(), m = t.match(/^[▲▼]?\s*([+\-]?\d+(?:\.\d+)?)\s*(%p|%)/); if (!m) { var a = t.match(/[+\-]\d+(?:\.\d+)?\s*%/g); if (a && a.length === 1) m = [0, a[0]]; } if (!m) return null; var v = parseFloat(m[1]); return /^▼/.test(t) ? -Math.abs(v) : v; }
/* ---------- 머리 · 발 ---------- */
function ulMark(g, x, y, sz, dark) {
  cRound(g, x, y, sz, sz, sz * 0.24, UL.C.gold); g.strokeStyle = UL.C.ink; g.lineWidth = sz * 0.12; g.lineCap = "butt"; g.lineJoin = "miter";
  var a = sz * 0.27, b = sz * 0.73; g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(x + b - sz * 0.02, y + a + sz * 0.02); g.moveTo(x + sz * 0.42, y + a); g.lineTo(x + b, y + a); g.lineTo(x + b, y + sz * 0.58); g.stroke();
}
/* 올라가는 계단 진행 표시 */
function ulSteps(g, xr, yb, page, total, dark) {
  var n = Math.min(12, total), at = total > 12 ? Math.ceil(page / total * n) : page, w = 11, gap = 5, x0 = xr - n * (w + gap) + gap;
  for (var i = 0; i < n; i++) { var h = 8 + (n > 1 ? 26 * i / (n - 1) : 26); g.fillStyle = i < at ? (dark ? UL.C.gold : UL.C.ink) : dark ? UL.C.inkLine : "#dcdee2"; if (i === at - 1) g.fillStyle = UL.C.gold; g.fillRect(x0 + i * (w + gap), yb - h, w, h); }
  return x0;
}
/* o: {dark, page, total, date, mkt:{name,c}, W, P} */
function ulTop(g, o) {
  o = o || {}; var P = o.P || UL.P, W = o.W || 1080, y = 70, dark = o.dark, xr = W - P;
  ulMark(g, P, y - 22, 38, dark); cText(g, "우상향연구소", P + 52, y + 7, 25, 800, dark ? UL.C.onInk : UL.C.ink);
  if (o.page && o.total > 1) xr = ulSteps(g, xr, y + 14, o.page, o.total, dark) - 22;
  if (o.date) { cText(g, o.date, xr, y + 7, 23, 600, dark ? UL.C.onInk2 : UL.C.sub, "right"); xr -= cW(g, o.date, 23, 600) + 14; }
  if (o.mkt) { var bw = cW(g, o.mkt.name, 22, 800) + 26; cRound(g, xr - bw, y - 20, bw, 38, 8, o.mkt.c); cText(g, o.mkt.name, xr - bw / 2, y + 7, 22, 800, "#ffffff", "center"); }
}
/* 발: 출처(왼쪽) · @uphill.lab(오른쪽) */
function ulFoot(g, src, o) {
  o = o || {}; var P = o.P || UL.P, W = o.W || 1080, H = o.H || 1350, y = H - 36, dark = o.dark, bw = cW(g, "@uphill.lab", 23, 800);
  g.fillStyle = dark ? UL.C.inkLine : UL.C.line; g.fillRect(P, H - 80, W - P * 2, 2);
  var s = String(src || "StockMind 집계 · 야후 파이낸스 종가"); if (!/투자 (권유|조언|판단)/.test(s)) s += " · 투자 권유 아님";
  cText(g, cFit(g, s, W - P * 2 - bw - 40, 20, 500), P, y, 20, 500, dark ? UL.C.onInk3 : UL.C.mute);
  cText(g, "@uphill.lab", W - P, y, 23, 800, dark ? UL.C.gold : UL.C.ink, "right");
}
function ulPaper(g, W, H, dark) { g.fillStyle = dark ? UL.C.ink : UL.C.paper; g.fillRect(0, 0, W, H); }
/* ---------- 그리기 기록(남은 자리에 맞춰 다시 앉히기) ---------- */
function ulRec(ctx) {
  var ops = [], on = false, maxY = 0, api = { ops: ops, start: function () { on = true; ops.length = 0; maxY = 0; }, stop: function () { on = false; }, maxY: function () { return maxY; } };
  function see(k, a) { var y = k === "fillRect" || k === "strokeRect" ? a[1] + a[3] : k === "fillText" ? a[2] + 6 : k === "drawImage" ? (a.length > 5 ? a[6] + a[8] : a.length > 3 ? a[2] + a[4] : a[2]) : k === "lineTo" || k === "moveTo" ? a[1] : k === "arcTo" ? a[3] : k === "arc" ? a[1] + a[2] : null; if (y != null && isFinite(y) && y > maxY) maxY = y; }
  api.g = typeof Proxy === "undefined" ? ctx : new Proxy(ctx, {
    get: function (t, k) { var v = t[k]; if (typeof v !== "function") return v; return function () { var a = Array.prototype.slice.call(arguments); if (on && k !== "measureText") { ops.push([k, a]); see(k, a); } return v.apply(t, a); }; },
    set: function (t, k, v) { t[k] = v; if (on) ops.push(["=" + String(k), v]); return true; }
  });
  api.play = function (dy) { ctx.save(); ctx.translate(0, dy); ops.forEach(function (o) { if (o[0].charAt(0) === "=") ctx[o[0].slice(1)] = o[1]; else ctx[o[0]].apply(ctx, o[1]); }); ctx.restore(); };
  return api;
}
/* ---------- 표지 그림: 그 묶음에 실제로 들어간 숫자 ---------- */
function ulLog(kind, data) { UL.log.push({ kind: kind, data: data }); }
function ulArtPick() {
  var best = null;
  UL.log.forEach(function (x, i) {
    var sc = 0;
    if (x.kind === "line" && x.data.length > 20) sc = 60 - i;
    if (x.kind === "bars") { var D = x.data.filter(function (d) { return typeof d.v === "number" && isFinite(d.v); }), mx = Math.max.apply(null, D.map(function (d) { return Math.abs(d.v); }).concat([0])), mn = Math.min.apply(null, D.map(function (d) { return Math.abs(d.v); }).concat([1e9])); if (D.length >= 3 && mx > 0 && mx > mn * 1.15) { sc = 80 - i * 3 + Math.min(10, D.length); if (D.some(function (d) { return String(d.l).length > 13; })) sc -= 45; } }
    if (sc && (!best || sc > best.sc)) best = { sc: sc, x: x };
  });
  return best ? best.x : null;
}
/* 큰 막대: 가장 큰 값만 금색, 이름은 질문형 표지일 때 '?'로 가린다 */
function ulArtBars(g, data, x, y, w, h, tease) {
  var D = data.filter(function (d) { return typeof d.v === "number" && isFinite(d.v); }).slice(0, 7), n = D.length, gap = n > 5 ? 16 : 24, bw = (w - gap * (n - 1)) / n;
  var mx = Math.max.apply(null, D.map(function (d) { return Math.max(0, d.v); })), mn = Math.min.apply(null, D.map(function (d) { return Math.min(0, d.v); })), hi = 0; D.forEach(function (d, i) { if (Math.abs(d.v) > Math.abs(D[hi].v)) hi = i; });
  var padT = mx > 0 ? 56 : 0, padB = mn < 0 ? 56 : 0, lab = 46, plot = h - padT - padB - lab, k = plot / ((mx - mn) || 1), base = y + padT + mx * k, only = mn >= 0 || mx <= 0;
  D.forEach(function (d, i) {
    var bx = x + i * (bw + gap), bh = Math.max(6, Math.abs(d.v) * k), pos = d.v >= 0, col = i === hi ? UL.C.gold : UL.C.barDim || "#3a414d", fs = Math.min(40, bw * 0.3);
    if (only && !pos) { g.fillStyle = col; g.fillRect(bx, base, bw, bh); ulTxt(g, d.txt || cPct(d.v / 100, 0), bx + bw / 2, base + bh + 42, bw + gap - 4, fs, 800, i === hi ? UL.C.gold : UL.C.onInk2, "center"); }
    else { g.fillStyle = col; g.fillRect(bx, pos ? base - bh : base, bw, bh); ulTxt(g, d.txt || cPct(d.v / 100, 0), bx + bw / 2, pos ? base - bh - 16 : base + bh + 42, bw + gap - 4, fs, 800, i === hi ? UL.C.gold : UL.C.onInk2, "center"); }
    var nm = i === hi && tease ? "?" : String(d.l || ""); ulTxt(g, nm, bx + bw / 2, only && !pos ? base - 18 : y + h - 6, bw + gap - 6, i === hi && tease ? 44 : 24, i === hi ? 800 : 600, i === hi ? UL.C.onInk : UL.C.onInk3, "center");
  });
  g.fillStyle = UL.C.inkLine; g.fillRect(x, base - 1, w, 2);
}
function ulArtLine(g, pts, x, y, w, h, lab) {
  var v = pts.map(function (p) { return p.v; }), mn = Math.min.apply(null, v), mx = Math.max.apply(null, v), k = (h - 90) / ((mx - mn) || 1), X = function (i) { return x + (w - 30) * i / (pts.length - 1); }, Y = function (a) { return y + h - 30 - (a - mn) * k; };
  var gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, "rgba(239,185,60,0.30)"); gr.addColorStop(1, "rgba(239,185,60,0)");
  g.beginPath(); g.moveTo(X(0), y + h); pts.forEach(function (p, i) { g.lineTo(X(i), Y(p.v)); }); g.lineTo(X(pts.length - 1), y + h); g.closePath(); g.fillStyle = gr; g.fill();
  g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(X(i), Y(p.v)); else g.moveTo(X(i), Y(p.v)); }); g.strokeStyle = UL.C.gold; g.lineWidth = 7; g.lineJoin = "round"; g.lineCap = "round"; g.stroke();
  var L = pts.length - 1, ex = X(L), ey = Y(pts[L].v); g.fillStyle = "rgba(239,185,60,0.28)"; g.beginPath(); g.arc(ex, ey, 26, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(ex, ey, 11, 0, 7); g.fill();
  if (lab) {   // 선과 겹치지 않는 쪽(위 · 아래)에 놓는다
    var fs = 46, lw = ulW(g, lab, fs, 800), i0 = 0; while (i0 < L && X(i0) < x + w - lw - 24) i0++; var ys = pts.slice(i0).map(function (p) { return Y(p.v); }), lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys), up = lo - y, dn = y + h - hi;
    ulText(g, lab, x + w, up >= dn ? Math.max(y + 36, lo - 40) : Math.min(y + h - 16, hi + 40 + fs * 0.8), fs, 800, UL.C.onInk, "right");
  }
}
/* 숫자가 없는 묶음: 우상향 계단(브랜드 무늬) */
function ulArtStairs(g, x, y, w, h) {
  var n = 7, gap = 14, bw = (w - gap * (n - 1)) / n; for (var i = 0; i < n; i++) { var bh = h * (0.16 + 0.84 * Math.pow(i / (n - 1), 1.25)); g.fillStyle = i === n - 1 ? UL.C.gold : (UL.C.stairs || ["#1c2027", "#20252d", "#252a33", "#2a303a", "#313844", "#39414e"])[i]; g.fillRect(x + i * (bw + gap), y + h - bh, bw, bh); }
}
/* 표지 한 장. sub: 문자열 또는 사실 줄 배열 */
function ulCoverDraw(g, o, art) {
  var W = 1080, H = o.H || 1350, P = UL.P, w = W - P * 2; ulPaper(g, W, H, true); ulTop(g, { dark: true, date: o.date });
  var hook = (Array.isArray(o.hook) ? o.hook : []).filter(Boolean), subs = (Array.isArray(o.sub) ? o.sub : [o.sub]).filter(Boolean).map(String), isList = Array.isArray(o.sub);
  var y = 196; if (o.small) { ulTxt(g, o.small, P, y, w, 30, 700, UL.C.gold); y += 34; }
  var artH = Math.round(H * (H > 1500 ? 0.36 : 0.33)), artY = H - 150 - artH, room = artY - y - 40;
  var subN = isList ? Math.min(4, subs.length) : 1, subH = subs.length ? (isList ? subN * 50 + 26 : 3 * 46 + 26) : 0;
  var F = ulFit(g, hook, w, Math.max(200, room - subH), 128, 60, 900, 1.17), ty = y + F.size * 0.96;
  F.lines.forEach(function (l, i) { ulRich(g, l, P, ty + i * F.lh, F.size, 900, UL.C.onInk, true); });
  var sy = ty + (F.lines.length - 1) * F.lh + 78;
  if (isList) subs.slice(0, subN).forEach(function (s, i) { var fs = 32; while (fs > 24 && ulW(g, cPlain(s), fs, 500) > w) fs -= 1; ulRich(g, s, P, sy + i * 50, fs, 500, UL.C.onInk2, true); });
  else if (subs.length) { var S = ulFit(g, [subs[0]], w, Math.max(90, Math.min(190, artY - sy + 20)), 34, 26, 500, 1.42); S.lines.slice(0, 5).forEach(function (l, i) { ulRich(g, l, P, sy + i * S.lh, S.size, 500, UL.C.onInk2, true); }); }
  if (art && art.kind === "bars") ulArtBars(g, art.data, P, artY, w, artH, /[?？]|어디|무엇|누가|누구|어떤|가장|1등|뭐/.test(hook.join(" ")));
  else if (art && art.kind === "line") ulArtLine(g, art.data, P, artY, w, artH, art.lab);
  else ulArtStairs(g, P, artY + 30, w, artH - 30);
  g.fillStyle = UL.C.inkLine; g.fillRect(P, H - 104, w, 2);
  var nx = o.total > 1 ? "넘겨 보기 · " + o.total + "장" : "@uphill.lab", nw = cW(g, nx, 27, 800); cText(g, nx, W - P - (o.total > 1 ? 44 : 0), H - 50, 27, 800, UL.C.gold, "right");
  if (o.total > 1) { g.strokeStyle = UL.C.gold; g.lineWidth = 4; g.lineCap = "round"; g.lineJoin = "round"; var ax = W - P - 26, ay = H - 60; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + 24, ay); g.moveTo(ax + 14, ay - 10); g.lineTo(ax + 24, ay); g.lineTo(ax + 14, ay + 10); g.stroke(); }
  cText(g, cFit(g, o.meta || cDate(Date.now()) + " 기준 · 과거 자료이며 투자 권유 아님", w - nw - 80, 20, 500), P, H - 51, 20, 500, UL.C.onInk3);
}
/* 표지를 만들고, 묶음의 숫자가 다 모이면(마무리 장을 만들 때) 그림을 넣어 다시 그린다 */
function ulCover(o) {
  var cv = document.createElement("canvas"); cv.width = 1080; cv.height = o.H || 1350; var g = cv.getContext("2d"); g.textBaseline = "alphabetic";
  UL.log = []; UL.heads = []; UL.cover = { g: g, o: o }; ulCoverDraw(g, o, o.art || null); return cv;
}
function ulCoverDone(total) { var c = UL.cover; UL.cover = null; if (!c) return; if (total) c.o.total = total; c.g.setTransform(1, 0, 0, 1, 0, 0); ulCoverDraw(c.g, c.o, c.o.art || ulArtPick()); }
/* 마무리 한 장 */
function ulClose(q, lines, foot, H) {
  H = H || 1350; var W = 1080, P = UL.P, w = W - P * 2, cv = document.createElement("canvas"); cv.width = W; cv.height = H; var g = cv.getContext("2d"); g.textBaseline = "alphabetic";
  ulPaper(g, W, H, true); ulTop(g, { dark: true });
  var ls = (lines || []).filter(Boolean), F = ulFit(g, [q], w, H * 0.36, 104, 62, 900, 1.2), ty = 250 + F.size * 0.6;
  F.lines.forEach(function (l, i) { ulRich(g, l, P, ty + i * F.lh, F.size, 900, UL.C.onInk, true); });
  var y = ty + (F.lines.length - 1) * F.lh + 96;
  var S = ulFit(g, [ls.join(" ")], w, 200, 40, 30, 500, 1.45); S.lines.forEach(function (l, i) { ulText(g, l, P, y + i * S.lh, S.size, 500, UL.C.onInk2); });
  var H4 = (UL.heads || []).map(function (s) { return String(s).replace(/\s+/g, " ").trim(); }).filter(function (s, i, a) { return s && a.indexOf(s) === i && cPlain(s) !== cPlain(q); }), H9 = H4.filter(function (s) { return /\d/.test(s); }); H4 = H4.length > 4 ? H4.filter(function (s) { return H9.indexOf(s) >= 0 && H9.indexOf(s) < 4 || H9.length < 4 && H4.filter(function (z) { return H9.indexOf(z) < 0; }).indexOf(s) >= 0 && H4.filter(function (z) { return H9.indexOf(z) < 0; }).indexOf(s) < 4 - H9.length; }) : H4; UL.heads = [];
  if (H4.length >= 2) {   // 저장할 이유: 이 묶음의 결론을 마지막 장에 모아 준다
    var y1 = y + S.lines.length * S.lh + 20, y2 = H - 214, rh4 = Math.min(150, (y2 - y1 - 40) / H4.length); cText(g, "한 장 요약", P, y1 + 6, 27, 700, UL.C.gold); y1 += 30;
    H4.forEach(function (s, i) { var ry = y1 + i * rh4; g.fillStyle = UL.C.inkLine; g.fillRect(P, ry, w, 2); var F4 = ulFit(g, [s], w - 64, rh4 - 22, 36, 24, 600, 1.3), ty4 = ry + (rh4 - F4.lines.length * F4.lh) / 2 + F4.size * 0.98; ulText(g, String(i + 1), P, ty4, F4.size, 800, UL.C.gold); F4.lines.slice(0, 3).forEach(function (l, k) { ulRich(g, l, P + 56, ty4 + k * F4.lh, F4.size, 600, UL.C.onInk, true); }); });
    g.fillStyle = UL.C.gold; g.fillRect(P, H - 196, w, 88); ulTxt(g, "저장해 두면 다음에 숫자와 비교할 수 있어요", W / 2, H - 140, w - 60, 34, 800, UL.C.ink, "center");
    ulFoot(g, "StockMind 집계 · 과거 자료이며 투자 권유 아님", { dark: true, H: H }); return cv;
  }
  var rows = [["save", "저장", "숫자가 바뀌면 다시 비교해 볼 수 있어요"], ["talk", "댓글", "생각을 남겨 주시면 다음 주제로 다뤄요"], ["follow", "팔로우", foot || "매일 아침 시장을 숫자로 정리해요"]], rh = 118, y0 = H - 130 - rows.length * rh;
  rows.forEach(function (r, i) {
    var ry = y0 + i * rh; g.fillStyle = UL.C.inkLine; g.fillRect(P, ry, w, 2);
    var ix = P + 6, iy = ry + rh / 2 - 22; g.strokeStyle = UL.C.gold; g.lineWidth = 5; g.lineJoin = "round"; g.lineCap = "round"; g.beginPath();
    if (r[0] === "save") { g.moveTo(ix + 5, iy); g.lineTo(ix + 37, iy); g.lineTo(ix + 37, iy + 44); g.lineTo(ix + 21, iy + 31); g.lineTo(ix + 5, iy + 44); g.closePath(); }
    else if (r[0] === "talk") { g.moveTo(ix, iy + 2); g.lineTo(ix + 44, iy + 2); g.lineTo(ix + 44, iy + 32); g.lineTo(ix + 22, iy + 32); g.lineTo(ix + 10, iy + 44); g.lineTo(ix + 10, iy + 32); g.lineTo(ix, iy + 32); g.closePath(); }
    else { g.moveTo(ix + 2, iy + 42); g.lineTo(ix + 40, iy + 4); g.moveTo(ix + 14, iy + 3); g.lineTo(ix + 41, iy + 3); g.lineTo(ix + 41, iy + 30); }
    g.stroke(); ulText(g, r[1], P + 84, ry + rh / 2 + 13, 38, 800, UL.C.onInk); ulTxt(g, r[2], P + 230, ry + rh / 2 + 11, w - 232, 28, 500, UL.C.onInk2);
  });
  ulFoot(g, "StockMind 집계 · 과거 자료이며 투자 권유 아님", { dark: true, H: H });
  return cv;
}
/* ---------- 순위·목록 줄 (모든 묶음 공용) ----------
   rows: [왼쪽 작은 글, 이름, 값, 색, 설명] — 왼쪽 글이 짧은 날짜·번호면 왼쪽 칸, 길면 이름 아래 설명으로.
   값이 대부분 %면 줄 바탕에 크기만큼 옅은 막대를 깔아 한눈에 비교된다. 첫 줄이 1위면 먹색으로 강조 */
function ulRows(c, rows, o) {
  o = o || {}; rows = (rows || []).filter(Boolean); if (!rows.length) return;
  var g = c.g, P = o.P || UL.P, W = (o.W || 1080) - P * 2, bot = o.bottom || ((typeof NB !== "undefined" ? NB.H : 1350) - 100), avail = bot - c.y, minH = 50;
  if (avail / rows.length < minH) rows = rows.slice(0, Math.max(1, Math.floor(avail / minH)));
  var h = Math.max(minH, Math.min(o.maxH || Math.round((rows.length <= 3 ? 188 : rows.length <= 5 ? 164 : 142) * (typeof NB !== "undefined" ? NB.H : 1350) / 1350), Math.floor(avail / rows.length))), y = c.y, N = rows.map(function (r) { return ulNum(r[2]); }), nn = N.filter(function (v) { return v != null; });
  var bar = nn.length >= Math.max(2, rows.length * 0.7), mx = bar ? Math.max.apply(null, nn.map(Math.abs)) : 0, sorted = bar && nn.length === rows.length && rows.length >= 3 && Math.abs(N[0]) === mx && mx > 0 && N.every(function (v, i) { return !i || Math.abs(v) <= Math.abs(N[i - 1]) + 1e-9; });
  if (bar && !o.noLog) ulLog("bars", rows.map(function (r, i) { var a = cPlain(String(r[1])).replace(/\s*\(.*\)$/, ""), b = cPlain(String(r[0] || "")).replace(/\s*\(.*\)$/, ""), n = (String(r[2]).match(/[+\-−]?\d[\d.,]*\s*%p?/) || [String(r[2])])[0]; return { l: (a.length > 11 || /%/.test(a)) && b && b.length < a.length ? b : a, v: N[i], txt: n }; }));
  var fs = Math.min(44, Math.max(25, Math.round(h * 0.34))), ms = Math.min(26, Math.max(21, Math.round(h * 0.23)));
  var left = rows.map(function (r) { return cPlain(String(r[0] == null ? "" : r[0])); }), lwm = Math.max.apply(null, left.map(function (s) { return s ? cW(g, s, ms + 1, 600) : 0; })), col = lwm > 0 && lwm <= 150 ? lwm + 26 : 0;
  rows.forEach(function (r, i) {
    var top1 = sorted && i === 0 && h >= 58, dark = top1, name = cPlain(String(r[1] == null ? "" : r[1])), val = cPlain(String(r[2] == null ? "" : r[2])), v = N[i], sub = [col ? "" : left[i], r[4] ? cPlain(String(r[4])) : ""].filter(Boolean).join(" · ");
    var vc = r[3] || UL.C.ink; if (vc === (typeof NB_C !== "undefined" && NB_C.navy)) vc = UL.C.ink; if (dark) vc = vc === UL.C.up || v > 0 && vc !== UL.C.ink ? UL.C.upOnInk : vc === UL.C.down || v < 0 && vc !== UL.C.ink ? UL.C.downOnInk : UL.C.gold;
    var rh = h - 6, vs = Math.min(fs + 8, 48), vmax = W * 0.42; while (vs > 22 && ulW(g, val, vs, 800) > vmax) vs -= 1; var vw = val ? Math.min(vmax, ulW(g, val, vs, 800)) : 0;
    if (dark) cRound(g, P - 16, y, W + 32, rh, 12, UL.C.ink);
    else if (bar && v != null && mx) { var bw = Math.max(8, Math.abs(v) / mx * W); g.fillStyle = v > 0 ? UL.C.upSoft : v < 0 ? UL.C.downSoft : UL.C.panel; if (!r[3] || r[3] === UL.C.ink) g.fillStyle = UL.C.panel; g.fillRect(P, y, bw, rh); }
    var nx = P + col + (bar && !dark ? 14 : 0), room = W - col - vw - (val ? 34 : 0) - 14, cy = y + rh / 2;
    if (col) cText(g, left[i], P + (bar && !dark ? 14 : 0), cy + ms * 0.36, ms + 1, 600, dark ? UL.C.onInk2 : UL.C.sub);
    if (sub && h >= 80) { ulTxt(g, name, nx, cy - 5, room, fs, 700, dark ? UL.C.onInk : UL.C.ink); ulTxt(g, sub, nx, cy + ms + 6, room, ms, 500, dark ? UL.C.onInk2 : UL.C.sub); }
    else if (sub) { var nw = ulW(g, name, fs, 700); if (nw + 18 + cW(g, sub, ms, 500) <= room) { ulText(g, name, nx, cy + fs * 0.36, fs, 700, dark ? UL.C.onInk : UL.C.ink); cText(g, sub, nx + nw + 18, cy + fs * 0.36 - 1, ms, 500, dark ? UL.C.onInk2 : UL.C.sub); } else if (nw < room * 0.62) { ulText(g, name, nx, cy + fs * 0.36, fs, 700, dark ? UL.C.onInk : UL.C.ink); ulTxt(g, sub, nx + nw + 18, cy + fs * 0.36 - 1, room - nw - 18, ms, 500, dark ? UL.C.onInk2 : UL.C.sub); } else ulTxt(g, name, nx, cy + fs * 0.36, room, fs, 700, dark ? UL.C.onInk : UL.C.ink); }
    else ulTxt(g, name, nx, cy + fs * 0.36, room, fs, 700, dark ? UL.C.onInk : UL.C.ink);
    if (val) ulText(g, val, P + W, cy + vs * 0.36, vs, 800, vc, "right");
    if (!dark && !bar) { g.fillStyle = UL.C.line; g.fillRect(P, y + h - 2, W, 2); }
    y += h;
  });
  c.y = y;
}
/* 설명 상자: 문장마다 한 줄 */
function ulNote(c, text, o) {
  o = o || {}; var g = c.g, P = UL.P, W = 1080 - P * 2, bot = o.bottom || ((typeof NB !== "undefined" ? NB.H : 1350) - 100), left = bot - c.y; if (left < 84 || !text) return;
  var S = (typeof hubSentences === "function" ? hubSentences(text) : [text]), fs = 36, L, tot; if (!S.length) return;
  for (; fs >= 22; fs -= 1) { L = S.map(function (s) { return ulLines(g, s, W - 72, fs, 600); }); tot = 0; L.forEach(function (x) { tot += x.length * fs * 1.45; }); tot += (S.length - 1) * 14; if (tot + 52 <= left) break; }
  var h = Math.min(left, tot + 56), y = c.y; cRound(g, P, y, W, h, 14, UL.C.panel); var ty = y + (h - tot) / 2 + fs * 1.02;
  L.forEach(function (x, i) { if (S.length > 1) { g.fillStyle = UL.C.gold; g.fillRect(P + 28, ty - fs * 0.56, 10, 10); } x.forEach(function (l) { ulRich(g, l, P + (S.length > 1 ? 54 : 34), ty, fs, 600, UL.C.ink2, false); ty += fs * 1.45; }); ty += 14; });
  c.y = y + h + 16;
}
/* 숫자 칸 */
function ulTiles(c, tiles, o) {
  o = o || {}; tiles = tiles.filter(Boolean); var g = c.g, P = UL.P, W = 1080 - P * 2, n = tiles.length, cols = n === 4 ? 2 : Math.min(3, n), rows = Math.ceil(n / cols), gap = 16, cw = (W - gap * (cols - 1)) / cols, h = o.h || (rows > 1 ? 196 : 232), vs = cols === 1 ? 120 : cols === 2 ? 84 : 72;
  tiles.forEach(function (t) { while (vs > 30 && ulW(g, cPlain(String(t.v)), vs, 800) > cw - 52) vs -= 2; });
  tiles.forEach(function (t, i) { var x = P + (i % cols) * (cw + gap), y = c.y + Math.floor(i / cols) * (h + gap), col = t.color && t.color !== (typeof NB_C !== "undefined" && NB_C.navy) ? t.color : UL.C.ink; cRound(g, x, y, cw, h, 14, UL.C.panel); ulText(g, cPlain(String(t.v)), x + 26, y + h * 0.5, vs, 800, col); var L = ulFit(g, [cPlain(String(t.l || ""))], cw - 48, h * 0.36, 27, 21, 600, 1.3); L.lines.slice(0, 3).forEach(function (l, k) { cText(g, l, x + 26, y + h * 0.5 + 44 + k * L.lh, L.size, 600, UL.C.sub); }); });
  c.y += rows * (h + gap) + 10;
}
/* 세로 막대: 남은 높이를 다 쓴다. 가장 큰 값은 진하게, 나머지는 옅게 */
function ulBars(c, items, o) {
  o = o || {}; items = (items || []).filter(function (x) { return x && isFinite(x.v); }); if (!items.length) { c.y += 40; return; }
  ulLog("bars", items.map(function (x) { return { l: x.l, v: Math.abs(x.v) <= 20 && !x.txt ? x.v * 100 : x.v, txt: x.txt || cPct(x.v, Math.abs(x.v) >= 0.1 ? 0 : 1) }; }));
  var g = c.g, P = UL.P, W = 1080 - P * 2, n = items.length, gap = n > 6 ? 14 : 24, bw = Math.min(170, (W - gap * (n - 1)) / n), x0 = P + (W - bw * n - gap * (n - 1)) / 2, bot = (o.bottom || (NB.H - 110)) - (o.reserve || 0), H = Math.max(240, Math.min(o.maxH || 620, bot - c.y));
  var mx = Math.max.apply(null, items.map(function (x) { return Math.max(0, x.v); })), mn = Math.min.apply(null, items.map(function (x) { return Math.min(0, x.v); })), hi = 0; items.forEach(function (x, i) { if (Math.abs(x.v) > Math.abs(items[hi].v)) hi = i; });
  var pt = mx > 0 ? 62 : 54, pb = mn < 0 ? 62 : 58, k = (H - pt - pb) / ((mx - mn) || 1), base = c.y + pt + mx * k, pair = items.every(function (x) { return x.color && typeof NB_C !== "undefined" && (x.color === NB_C.grey || x.color === NB_C.navy); });
  items.forEach(function (it, i) {
    var x = x0 + i * (bw + gap), h = Math.max(6, Math.abs(it.v) * k), pos = it.v >= 0, col = pair ? it.color : pos ? UL.C.up : UL.C.down;
    g.globalAlpha = pair || i === hi || n <= 2 ? 1 : 0.42; g.fillStyle = col; g.fillRect(x, pos ? base - h : base, bw, h); g.globalAlpha = 1;
    ulTxt(g, it.txt || cPct(it.v), x + bw / 2, pos ? base - h - 16 : base + h + 42, bw + gap - 4, 36, 800, pair ? UL.C.ink : col, "center");
    var L = ulFit(g, [String(it.l)], bw + gap - 8, 60, 26, 20, 600, 1.15); L.lines.slice(0, 2).forEach(function (l, m) { cText(g, l, x + bw / 2, pos ? base + 38 + m * L.lh : base - 16 - (L.lines.length - 1 - m) * L.lh, L.size, 600, UL.C.ink2, "center"); });
  });
  g.fillStyle = UL.C.ink; g.fillRect(P, base - 1, W, 2); c.y += H + 18;
}
