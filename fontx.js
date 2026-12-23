/* ============================================================ v18.01 카드 글꼴 보증 — 카드에 깨진 글자(▤)가 나오지 않게
   왜 깨졌나: 앱은 글꼴을 92조각으로 나눠 필요한 조각만 받는다. 로봇(GitHub 실행기)에는 한글 글꼴이 하나도 없어서,
             조각이 도착하기 전에 카드를 찍으면 그 조각의 글자(숫 · 넓 …)만 '글자 없음' 표시로 찍혔다. 또 이 글꼴에는 한자가 없어 뉴스 제목의 美 · 中도 같은 표시가 됐다.
   이제는: ① 한글 11,172자가 모두 든 글꼴 파일을 앱에서 통째로 받은 뒤에 그린다(PretendardVariable.woff2 · SIL OFL 1.1)
           ② 그 글꼴에 없는 글자(한자 · 기호)만 본고딕 웹폰트로 채운다
           ③ 다 그린 뒤 글자를 하나씩 찍어 '글자 없음' 모양과 견준다 — 남아 있으면 숨기지 않고 어느 글자인지 알린다
   ============================================================ */
var FX = { p: null, on: false, alt: null, last: "", ver: 1, busy: "" };
var FX_SRC = ["PretendardVariable.woff2?v=1.3.9", "PretendardVariable.woff2?v=1.3.9", "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/variable/woff2/PretendardVariable.woff2", "https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/woff2/PretendardVariable.woff2"];
var FX_ALT = "https://cdn.jsdelivr.net/npm/@fontsource-variable/noto-sans-kr@5.3.2/index.css";
CARD_FONT = CARD_FONT.replace('"Pretendard Variable", ', '"Pretendard Variable", "Noto Sans KR Variable", ');

function fxLimit(p, ms) { var t; return Promise.race([p, new Promise(function (_, no) { t = setTimeout(function () { no(new Error("시간 초과")); }, ms); })]).finally(function () { clearTimeout(t); }); }
function fxOk() { return !!(window.FontFace && document.fonts && document.fonts.add && document.fonts.load); }
/* ① 글꼴 전체 — 한 번만 받는다. 실패하면 다음에 부를 때 다시 시도한다 */
function fxFull() {
  if (FX.p) return FX.p; if (!fxOk()) return Promise.resolve(false);
  var p = FX_SRC.reduce(function (q, u, i) {
    return q.catch(function () { return new Promise(function (r) { setTimeout(r, i * 700); }).then(function () { var f = new FontFace("Pretendard Variable", 'url("' + u + '") format("woff2")', { weight: "45 920", style: "normal" }); return fxLimit(f.load(), 25000).then(function (x) { document.fonts.add(x); }); }); });
  }, Promise.reject(new Error("시작")));
  return (FX.p = p.then(function () { FX.on = true; return true; }, function () { FX.p = null; return false; }));
}
/* ② 글꼴에 없는 글자를 채울 본고딕(조각 웹폰트라 필요한 글자만 받는다) */
function fxAlt(chars) {
  if (!fxOk() || !chars) return Promise.resolve(false);
  if (!FX.alt) FX.alt = fxLimit(new Promise(function (ok, no) { var l = document.createElement("link"); l.rel = "stylesheet"; l.href = FX_ALT; l.onload = ok; l.onerror = function () { l.remove(); no(new Error("스타일을 받지 못함")); }; document.head.appendChild(l); }), 15000).then(function () { return true; }, function () { FX.alt = null; return false; });
  return FX.alt.then(function (y) { return y ? fxLimit(document.fonts.load('700 40px "Noto Sans KR Variable"', chars), 20000).then(function (L) { return L.length > 0; }) : false; }).catch(function () { return false; });
}
/* ③ 깨진 글자 찾기 — 글자를 작은 판에 찍어 '어느 글꼴에도 없는 글자'의 모양과 같은지 본다 */
function fxMiss(txt) {
  var U = Array.from(new Set(Array.from(String(txt || "")))).filter(function (c) { return c > "~" && !/[\s\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufe00-\ufe0f\ufeff]/.test(c); }); if (!U.length) return "";
  var cv = document.createElement("canvas"); cv.width = cv.height = 36; var g = cv.getContext("2d", { willReadFrequently: true }); g.font = "700 26px " + CARD_FONT; g.textBaseline = "middle"; g.fillStyle = "#000";
  var shot = function (c) { g.clearRect(0, 0, 36, 36); g.fillText(c, 2, 18); var d = g.getImageData(0, 0, 36, 36).data, h = 5381, n = 0; for (var i = 3; i < d.length; i += 4) { if (d[i]) n++; h = ((h * 33) ^ d[i]) >>> 0; } return n ? h : 0; };
  var none = {}; ["\u0378", "\u0380", "\ud87f\udffd"].forEach(function (c) { var h = shot(c); if (h) none[h] = 1; });
  return U.filter(function (c) { return none[shot(c)]; }).join("");
}
/* 그리기를 감싼다: 글꼴 준비 → 그리기 → 빠진 글자가 있으면 채우고 다시 그리기 → 마지막 검사 */
function fxDraw(draw) {
  if (!fxOk()) return Promise.resolve().then(draw);
  return fxFull().then(function (full) {
    return Promise.resolve().then(draw).then(function (v) {
      var txt = CARD_TXT, flat = txt.replace(/\s+/g, ""), again = false, job = Promise.resolve();
      if (!full && flat && !document.fonts.check('700 40px "Pretendard Variable"', flat)) { again = true; job = fxLimit(document.fonts.load('700 40px "Pretendard Variable"', flat), 20000).catch(function () {}); }
      return job.then(function () { var m = fxMiss(txt); if (!m) return; return fxAlt(m).then(function (y) { if (y) again = true; }); }).then(function () { return again ? draw() : v; }).then(function (r) { FX.last = fxMiss(CARD_TXT); if (FX.last) console.warn("[글꼴] 그리지 못한 글자: " + FX.last); return r; });
    });
  });
}
(function () {
  if (typeof hubFonts === "function") { var h0 = hubFonts; hubFonts = function (fn) { return fxDraw(function () { return h0(fn); }); }; }
  if (typeof aiDeck === "function") { var a0 = aiDeck; aiDeck = function () { var A = arguments, T = this; return fxDraw(function () { CARD_TXT = ""; return a0.apply(T, A); }); }; }
  if (typeof ocFontsThen === "function") { var o0 = ocFontsThen; ocFontsThen = function (d, done) { fxFull().then(function () { o0(d, done); }); }; }
  if (typeof cText === "function") { var c0 = cText; cText = function (g, s) { s = String(s); if (!/[✔☑✕✖✗✘]/.test(s)) return c0.apply(this, arguments); var a = Array.prototype.slice.call(arguments), t = a[1] = s.replace(/[✔☑]/g, "✓").replace(/[✕✖✗✘]/g, "×"); if (CARD_FIT && CARD_FIT.s === s) CARD_FIT.s = t; return c0.apply(this, a); }; }   // 어느 글꼴에도 없는 표시는 같은 뜻의 있는 글자로
  /* 카드를 만드는 사람(운영자)만 미리 받아 둔다 — 방문자는 카드를 만들지 않으므로 받지 않는다 */
  var warm = function () { setTimeout(function () { try { if (typeof isOwner === "function" && isOwner()) fxFull(); } catch (e) {} }, 2500); };
  if (document.readyState === "complete") warm(); else window.addEventListener("load", warm);
})();

/* ---------- 오늘 카드 다시 그리기: 그림만 새로 그려 바꿔 넣는다. Claude는 쓰지 않는다 ---------- */
function fxOld(d) { return !!d && !d.fx && !/^report:/.test(d.ctx); }
function fxNums(t) { return String(t || "").match(/\d[\d,]*(?:\.\d+)?/g) || []; }
function fxRepaint(ids, tick) {   // ids = ["coin:0", …] → {ok, bad:[이유], odd:[숫자가 달라진 묶음]}
  if (AT.run) return Promise.reject(new Error("자동 작업이 도는 중이에요. 끝난 뒤에 눌러 주세요")); var out = { ok: 0, bad: [], odd: [], miss: [] }, mk0 = typeof smMk === "function" ? smMk() : "all", size0 = hubSize(), runs = {}, n = 0; tick = tick || function () {};
  tick("시세를 읽는 중");
  return fxFull().then(function () { return AT_STEP.boot.run({}); }).then(function () { return Promise.all([typeof wdLoad === "function" ? wdLoad().catch(function () {}) : null, typeof smDailyFetch === "function" ? smDailyFetch().catch(function () {}) : null, typeof krxLoad === "function" ? krxLoad(false).catch(function () {}) : null]); }).then(function () {
    if (size0 !== "post") cardSizeApply("post");
    return ids.reduce(function (p, id) { return p.then(function () {
      var d = atFind(id), s = id.split(":")[0]; if (!d || /^report:/.test(d.ctx)) return; tick(++n + " / " + ids.length + "  " + d.t); FX.last = "";
      return atLimit(atBuild({ mk: d.mk, ctx: d.ctx, t: d.t }, { slot: s }), 90000, d.t).then(function (list) {
        if (!list || !list.length) throw new Error("데이터가 아직 없어요"); var miss = FX.last, txt = String(CARD_TXT || ""), lost = 0;
        return list.reduce(function (q, it, i) { return q.then(function () { var b = atJpeg(it.cv); return atPost({ img: { day: atDay(), slot: s, d: d.d, i: i, b64: b } }).then(function (j) { if (!j || !j.ok) throw 0; AT.img[[atDay(), s, d.d, i].join(":")] = b; }).catch(function () { lost++; }); }); }, Promise.resolve()).then(function () {
          if (lost) throw new Error(lost + "장을 서버에 저장하지 못했어요");
          var names = list.map(function (i) { return i.name; }), fresh = atCap({ mk: d.mk, ctx: d.ctx, t: d.t }, list); d.n = list.length; d.names = names; d.fx = FX.ver; d.miss = miss; if (miss) out.miss.push(d.t + "(" + miss + ")");
          if (d.cap && d.cap.ai) { var have = {}; fxNums(txt + " " + (fresh ? [fresh.ig, fresh.th, fresh.r1, fresh.r2].join(" ") : "")).forEach(function (x) { have[x] = 1; }); var odd = fxNums([d.cap.ig, d.cap.th, d.cap.r1, d.cap.r2].join(" ")).filter(function (x, i, A) { return /[.,]/.test(x) && !have[x] && A.indexOf(x) === i; }).slice(0, 8); if (odd.length) { d.cap.odd = odd; out.odd.push(d.t); } }
          else if (fresh) d.cap = fresh; runs[s] = 1; out.ok++;
        });
      }).catch(function (e) { out.bad.push(d.t + " — " + ((e && e.message) || "그리지 못했어요")); });
    }); }, Promise.resolve());
  }).then(function () { return Promise.all(Object.keys(runs).map(function (s) { return atPost({ log: { day: atDay(), slot: s, run: AT.today.runs[s] } }).then(function (j) { if (!j || !j.ok) throw 0; }).catch(function () { out.bad.push("바뀐 기록을 서버에 저장하지 못했어요"); }); })); })
    .finally(function () { if (size0 !== "post") cardSizeApply(size0); CARD_STYLE = "regular"; CARD_SERIES = ""; CARD_UNIT = ""; CARD_MKT = null; try { smSetMk(mk0, true); } catch (e) {} }).then(function () { return out; });
}
function fxSay(o) { var m = o.ok ? o.ok + "묶음을 다시 그렸어요" : "다시 그리지 못했어요"; if (o.odd.length) m += ". 글과 숫자가 달라진 묶음은 ‘올리기 전 확인’에 표시했어요"; if (o.miss.length) m += ". 아직 깨진 글자: " + o.miss.join(", "); if (o.bad.length) m += ". " + o.bad.join(" / "); return m; }
