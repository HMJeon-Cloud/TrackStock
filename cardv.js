/* ============================================================ v18.00 카드 — 찌그러진 글자와 빈 아래쪽을 없애고, 리포트 카드는 연구 노트 판으로
   1 다시 앉히기   넘치면 세로로 눌러 담던 것을, 결론을 먼저 줄이고 그래도 넘칠 때만 글자와 간격을 같은 비율로 줄인다(글자 모양은 그대로).
                   남으면 결론을 키우고 근거의 줄 간격과 막대 · 칸 높이를 넓혀 아래까지 채운다.
   2 리포트 판     리포트 카드는 흰 종이 + 명조 제목 + 먹 줄. 시황 카드(먹색 표지 · 굵은 고딕)와 피드에서 구별된다.
   ============================================================ */
var CV = { paper: false, used: false, ok: true };
var CV_PAPER = { ink: "#ffffff", onInk: "#14161c", onInk2: "#3d4452", onInk3: "#7a8494", inkLine: "#d9dce1", inkPanel: "#f3f4f6", gold: "#a87118", barDim: "#cdd2da", stairs: ["#eceef1", "#e4e7eb", "#dadee4", "#cfd4dc", "#c3cad4", "#b6bfca"] };
(function () {
  if (typeof cFont !== "function" || typeof nbFoot !== "function") return;
  var f0 = cFont; cFont = function (g, size, w) { if (CV.paper && w === 900) { CV.used = true; g.font = "600 " + size + 'px "Noto Serif KR","Pretendard Variable","Noto Sans KR Variable","Nanum Myeongjo",serif'; } else f0(g, size, w); };
  /* 기록한 그리기를 세로 자리만 바꿔 다시 그린다. k = 간격 비율, fk = 글자 비율 */
  function replay(ctx, ops, s0, s1, k, fk) {
    var Y = function (y) { return s1 + (y - s0) * k; }, H = function (h) { return Math.abs(h) <= 5 ? h : h * k; }; ctx.save();
    ops.forEach(function (o) {
      var n = o[0], a = o[1]; if (n.charAt(0) === "=") { var p = n.slice(1); ctx[p] = p === "font" && fk !== 1 ? String(a).replace(/(\d+(?:\.\d+)?)px/, function (_, v) { return (v * fk).toFixed(1) + "px"; }) : a; return; } a = a.slice();
      if (n === "fillText" || n === "strokeText") { a[2] = Y(a[2]); if (a[3] != null && fk !== 1) a[3] = a[3]; }
      else if (n === "fillRect" || n === "strokeRect" || n === "rect" || n === "clearRect" || n === "roundRect") { if (Math.abs(a[2] - a[3]) < 1 && a[3] <= 16) a[1] = Y(a[1] + a[3] / 2) - a[3] / 2; else { var y = a[1], h = a[3]; a[1] = Y(y); a[3] = H(h); } }
      else if (n === "moveTo" || n === "lineTo") a[1] = Y(a[1]); else if (n === "arcTo") { a[1] = Y(a[1]); a[3] = Y(a[3]); } else if (n === "arc" || n === "ellipse") a[1] = Y(a[1]);
      else if (n === "bezierCurveTo") { a[1] = Y(a[1]); a[3] = Y(a[3]); a[5] = Y(a[5]); } else if (n === "quadraticCurveTo") { a[1] = Y(a[1]); a[3] = Y(a[3]); } else if (n === "drawImage" && a.length > 2) { if (a.length > 5) a[6] = Y(a[6]); else a[2] = Y(a[2]); }
      ctx[n].apply(ctx, a);
    }); ctx.restore();
  }
  nbFoot = function (c, src) {
    var g = c.ctx, R = c.rec, B = NB.H - 104; R.stop();
    if (R.ops.length && c.lines) {
      var bad = R.ops.some(function (o) { return /^(translate|rotate|scale|transform|setTransform|clip)$/.test(o[0]); }), mY = R.maxY(), s0 = c.split, body = mY - s0, paint = function (room, max, top) { ulPaper(g, NB.W, NB.H); ulTop(g, { page: c.page, total: c.total }); return nbHeadDraw(g, c, room, max, top); };
      if (mY > NB.H - 90 && !bad) {   // 넘침: 결론을 먼저 줄이고, 모자라면 근거를 같은 비율로
        var h1 = nbHeadDraw(g, c, 200, 54, null), s1 = NB_TOP + h1 + 30, k = Math.min(1, (NB.H - 98 - s1) / body), fk = k > 0.93 ? 1 : Math.max(0.72, k + 0.03); paint(200, 54, NB_TOP); replay(g, R.ops, s0, s1, k, fk);
      } else {
        var spare = B - Math.max(mY, Math.min(c.y, B) - 30);
        if (spare > 40 && !bad) {   // 남음: 결론 → 간격 → 위아래 여백 순서로 나눠 채운다
          var room = c.headH + spare * 0.5, h2 = nbHeadDraw(g, c, room, 92, null), dh = Math.max(0, h2 - c.headH), left = spare - dh, k2 = Math.min(1.32, 1 + left * 0.82 / Math.max(120, body)), used = body * (k2 - 1), rest = Math.max(0, left - used), top = NB_TOP + rest * 0.16;
          paint(room, 92, top); replay(g, R.ops, s0, top + Math.max(h2, 0) + 34 + rest * 0.24, k2, 1);
        } else if (spare > 60) { paint(c.headH, 70, NB_TOP); R.play(spare * 0.3); }
      }
    }
    ulFoot(g, src || "StockMind 집계 · 야후 파이낸스 종가 · 과거 자료", { H: NB.H });
  };
  /* 리포트 판 */
  var swap = function (fn) { return function () { if (!CV.paper) return fn.apply(this, arguments); var C0 = UL.C; UL.C = Object.assign({}, C0, CV_PAPER); try { return fn.apply(this, arguments); } finally { UL.C = C0; } }; };
  var mk0 = ulMark; ulMark = function (g, x, y, sz) { var C0 = UL.C; if (CV.paper) UL.C = Object.assign({}, C0, { gold: "#efb93c", ink: "#0f1216" }); try { mk0.apply(this, arguments); } finally { UL.C = C0; } };
  var cd0 = ulCoverDraw; ulCoverDraw = swap(function (g, o, art) { cd0(g, o, art); if (CV.paper) { g.fillStyle = "#14161c"; g.fillRect(UL.P, 124, 1080 - UL.P * 2, 4); } }); ulClose = swap(ulClose);
  var hd0 = hubDraw; hubDraw = function (spec) { var on = CV.ok && /리포트|연구 ?노트/.test(String(spec && spec.small || "")); CV.paper = on; try { return hd0(spec); } finally { CV.paper = false; } };
  /* 명조 글꼴: 쓰인 글자 조각만 받아 온 뒤 다시 그린다. 못 받으면 고딕으로 그린다 */
  var hf0 = hubFonts; hubFonts = function (fn) {
    CV.used = false; var run = function () { CV.used = false; return fn(); };
    return hf0(run).then(function (r) { if (!CV.used || !document.fonts || !document.fonts.load) return r; var txt = CARD_TXT.replace(/\s+/g, ""); return document.fonts.load('600 40px "Noto Serif KR"', txt).then(function (L) { if (!L || !L.length) throw new Error("no font"); }).catch(function () { CV.ok = false; }).then(function () { var v = fn(); CV.ok = true; return v; }); });
  };
})();
