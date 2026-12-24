/* ============================================================ v17.10 내 Claude 연결 (운영자 전용)
   AI 작업은 API가 아니라 운영자의 Claude 구독으로 돈다 — 서버가 작업 번호(job)를 주면 여기서 끝날 때까지 물어보고 결과를 돌려준다.
   ① smJobWait: 어느 화면에서 부탁했든 기다려 주는 공용 함수  ② 화면 아래 '지금 하는 일' 알림  ③ 연결 상태 · 사용량 · 처음 연결 순서  ④ Claude가 그린 그림(SVG)을 카드로 바꾸기
   서버: /api/channel?op=wk (api/_sub.js) · 실행기: GitHub Actions scripts/claude-sub.mjs
   ============================================================ */
var SB = { st: null, jobs: {}, open: false, busy: false };
var SB_NM = { ping: "연결 시험", world: "시장 · 세계 정리", core: "본질 · 변수 점검", cal: "경제 일정 확인", daily: "오늘 브리핑", report: "리포트 글", copy: "업로드 글", check: "글 검수", card: "카드 문구", plan: "카드 기획", image: "카드 그림", read: "글자 읽기", analyst: "종목 분석", inspect: "분석 재검토", review: "직접 검토", anomaly: "데이터 원인", why: "이슈 이유", brief: "해설", retro: "회고", rpick: "리포트 고르기", guru: "구루", guruN: "구루 발언 조사", guruA: "구루 해석", guruS: "구루 종합", follow: "실적 팔로업", ai: "카드 AI", claude: "Claude" };
function sbName(t) { return SB_NM[t] || (/^follow/.test(t) ? "실적 팔로업" : /^guru/.test(t) ? "구루" : "Claude 작업"); }
function sbE(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function sbApi(p) { return smDailyPost(Object.assign({ _op: "wk" }, p)); }
function sbDur(s) { return s < 60 ? s + "초" : Math.floor(s / 60) + "분 " + (s % 60) + "초"; }
function sbWhen(ms) { var d = new Date(ms + 9 * 3600e3), t = new Date(Date.now() + 9 * 3600e3), hm = d.toISOString().slice(11, 16); return d.toISOString().slice(0, 10) === t.toISOString().slice(0, 10) ? "오늘 " + hm : (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + " " + hm; }

/* ---------- ① 기다리기 ----------
   서버 답이 { ok, job, pending } 이면 끝날 때까지 물어보고 '진짜 답'을 돌려준다. 그 밖의 답은 그대로 지나간다.
   o.key 를 주면 작업 번호를 이 기기에 남겨, 화면을 닫았다 열어도 smJobResume(key)로 이어 받는다 */
function smJobWait(j, o) {
  o = o || {}; if (!j || !j.ok || !j.job || !j.pending) return Promise.resolve(j);
  var id = j.job, t0 = o.at || Date.now(), J = SB.jobs[id] = { t: j.task, at: t0, st: "wait", wk: j.wk || "" }, miss = 0; sbPill();
  if (o.key) try { localStorage.setItem("sm.jk:" + o.key, JSON.stringify({ id: id, at: t0, t: j.task })); } catch (e) {}
  var end = function (v) { delete SB.jobs[id]; if (o.key) try { localStorage.removeItem("sm.jk:" + o.key); } catch (e) {} sbPill(); if (!Object.keys(SB.jobs).length) setTimeout(function () { sbLoad().then(function () { if (typeof atPaint === "function" && !(typeof AT !== "undefined" && (AT.run || AT.open))) atPaint(); }); }, 1200); return v; };
  return new Promise(function (ok) {
    var tick = function () {
      sbApi({ job: id }).then(function (k) {
        miss = 0; if (k && k.pending) { J.st = k.st; J.wk = k.wk; sbPill(); if (o.onWait) try { o.onWait(Math.round((Date.now() - t0) / 1000), k); } catch (e) {}
          if (Date.now() - t0 > 60 * 60e3) return ok(end({ ok: false, reason: "TIMEOUT", msg: "1시간이 지나도 끝나지 않아 기다리기를 멈췄어요" })); return setTimeout(tick, k.st === "run" ? 3500 : 5000); }
        ok(end(k || { ok: false, reason: "EMPTY", msg: "서버 답이 비어 있어요" }));
      }).catch(function () { if (++miss > 40) return ok(end({ ok: false, reason: "NET", msg: "인터넷 연결이 끊겨 결과를 받지 못했어요" })); setTimeout(tick, 6000); });   // 잠깐 끊긴 것은 다시 물어본다
    };
    setTimeout(tick, 1500);
  });
}
function smJobResume(key, o) { var p = null; try { p = JSON.parse(localStorage.getItem("sm.jk:" + key) || "null"); } catch (e) {} if (!p || !p.id || Date.now() - p.at > 5 * 3600e3) return null; return smJobWait({ ok: true, job: p.id, pending: true, task: p.t }, Object.assign({ key: key, at: p.at }, o || {})); }
/* 공용 요청 함수 둘(smDailyPost의 _op · proPost)에 붙인다 — 부르는 화면은 고칠 것이 없다 */
(function () {
  var d0 = smDailyPost; smDailyPost = function (p) { var r = d0.apply(this, arguments); return p && /^(copy|ai|guru)$/.test(p._op || "") ? r.then(function (j) { return smJobWait(j); }) : r; };
  if (typeof proPost === "function") { var p0 = proPost; proPost = function (op) { var r = p0.apply(this, arguments); return op === "guru" ? r.then(function (j) { return smJobWait(j); }) : r; }; }
})();

/* ---------- ② 지금 하는 일 ---------- */
function sbPill() {
  var ks = Object.keys(SB.jobs), el = document.getElementById("sbPill"); if (!ks.length) { if (el) el.remove(); clearInterval(SB.tm); SB.tm = null; return; }
  if (!el) { el = document.createElement("button"); el.type = "button"; el.id = "sbPill"; el.onclick = function () { el.classList.toggle("min"); }; document.body.appendChild(el); }
  if (!SB.tm) SB.tm = setInterval(sbPill, 1000);
  var L = ks.map(function (k) { return SB.jobs[k]; }).sort(function (a, b) { return (b.st === "run") - (a.st === "run") || a.at - b.at; }), x = L[0], sec = Math.round((Date.now() - x.at) / 1000);
  var tx = x.st === "run" ? "하는 중" : x.wk === "waking" || x.wk === "woken" ? "GitHub에서 켜는 중 (1분쯤)" : x.wk === "later" ? "GitHub가 시작하기를 기다려요. 몇 시간 걸릴 수 있어요" : "차례를 기다리는 중";
  el.setAttribute("aria-label", "Claude 작업 진행 " + sbName(x.t)); el.innerHTML = '<i aria-hidden="true"></i><span><b>' + sbE(sbName(x.t)) + '</b><small>' + tx + " · " + sbDur(sec) + (L.length > 1 ? " · 외 " + (L.length - 1) + "건" : "") + '</small></span>';
}

/* ---------- ③ 연결 상태 · 사용량 ---------- */
function sbLoad() { return sbApi({ status: 1 }).then(function (j) { if (j && j.ok) SB.st = j; return SB.st; }).catch(function () { return SB.st; }); }
function sbState(S) {   // 화면에 보일 상태 한 가지로
  var i = (S && S.info) || {}; if (!S) return { k: "load", t: "확인하는 중" };
  if (i.err && i.err.at > (i.okAt || 0)) return { k: "bad", t: i.err.k === "NO_TOKEN" ? "구독 토큰이 아직 없어요" : "연결이 끊겼어요", d: i.err.msg, setup: 1 };
  if (i.lim) return { k: "warn", t: "사용 한도에 닿아 쉬는 중", d: i.lim.msg };
  if (!i.okAt) return { k: "bad", t: "아직 연결 전이에요", d: "아래 순서대로 한 번만 해 두면, 그다음부터는 모두 자동이에요.", setup: 1 };
  if (S.running) return { k: "run", t: "작업하는 중", d: "지금 " + S.running + "건을 처리하고 있어요" + (S.wait ? " · 기다리는 일 " + S.wait + "건" : "") };
  return { k: "ok", t: "연결됨", d: "마지막으로 답한 때 " + sbWhen(i.okAt) + (i.model ? " · " + String(i.model).replace(/^claude-/, "") : "") + (S.wait ? " · 기다리는 일 " + S.wait + "건" : "") };
}
function sbCardHtml() {
  var S = SB.st, x = sbState(S), i = (S && S.info) || {}, u = i.use || {}, bar = function (t, v, lim) { if (!v) return ""; var on = v.reset > Date.now(), p = on ? Math.round(v.u * 100) : 0; return '<li><div><span>' + t + '</span><b>' + p + '%</b></div><div class="bar"><i class="' + (p >= (lim || 90) ? "bad" : p >= 70 ? "warn" : "") + '" style="width:' + Math.min(100, p) + '%"></i>' + (lim ? '<em style="left:' + lim + '%" title="여기까지 쓰면 쉬어요"></em>' : "") + '</div><small>' + (on ? sbWhen(v.reset) + "에 다시 채워져요" : "새로 채워졌어요") + '</small></li>'; };
  var m = (S && S.month) || {}, by = {}; Object.keys(m.by || {}).forEach(function (k) { if (k === "ping") return; var n = sbName(k); by[n] = (by[n] || 0) + m.by[k]; }); var L = Object.keys(by).map(function (k) { return [k, by[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6);
  var h = '<section class="atBox sbBox"><h3>내 Claude 연결 <small>모든 AI 작업이 내 구독으로 돌아요' + (S ? ", " + ({ mix: "섞어 쓰기", save: "아껴 쓰기" }[S.model] || "모두 Opus 5.6") : "") + '</small></h3><div class="sbSt ' + x.k + '"><span class="i">' + (typeof atIc === "function" ? atIc(x.k === "load" ? "run" : x.k) : "") + '</span><div><b>' + sbE(x.t) + '</b>' + (x.d ? '<p>' + sbE(x.d) + '</p>' : "") + '</div><button class="wdBtn" data-sb="test"' + (SB.busy ? " disabled" : "") + '>' + (SB.busy ? "확인하는 중" : "연결 시험") + '</button></div>';
  if (SB.msg) h += '<p class="sbMsg">' + sbE(SB.msg) + '</p>';
  if (u.five || u.week) h += '<ul class="sbUse">' + bar("5시간 사용량", u.five) + bar("주간 사용량", u.week, S.weekMax) + '</ul><p class="d">claude.ai에서 직접 쓰는 양과 합쳐진 숫자예요(' + sbWhen(u.at) + ' 기준). 주간 ' + S.weekMax + '%를 넘으면 자동 작업이 먼저 쉬어서 내가 쓸 몫을 남겨요.</p>';
  if (L.length) h += '<ul class="sbBy">' + L.map(function (y) { return '<li><span>' + sbE(y[0]) + '</span><b>' + y[1] + '번</b></li>'; }).join("") + '</ul>';
  if (S && i.okAt && !S.gh) h += '<p class="sbHint"><b>GH_TOKEN이 아직 없어요.</b> 없으면 버튼으로 부탁한 일과 매일 자동 작업이 GitHub 예약을 기다리느라 몇 시간씩 늦어요. 아래 3번을 한 번 해 주세요.</p>';
  h += '<details class="sbHow"' + (x.setup || SB.open ? " open" : "") + '><summary>' + (i.okAt && !x.setup ? "연결 방법 다시 보기" : "처음 한 번만 — 연결하는 순서") + '</summary>' + sbHowHtml(S, i) + '</details>';
  return h + '</section>';
}
function sbHowHtml(S, i) {
  var repo = i.repo ? "https://github.com/" + i.repo : "", link = function (u, t) { return '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>'; }, code = function (t) { return '<span class="sbCode"><code>' + sbE(t) + '</code><button class="wdBtn" data-sbcp="' + sbE(t) + '">복사</button></span>'; }, done = function (b) { return b ? ' <em class="ok">됨</em>' : ""; };
  return '<ol class="sbSteps"><li><b>내 PC에서 구독 토큰 만들기</b>' + done(i.okAt || i.token) + '<p>윈도우는 PowerShell을 열고 두 줄을 차례로 실행해요. 두 번째 줄에서 브라우저가 열리면 Claude에 로그인하고 허용을 누르면, 창에 <b>sk-ant-oat</b>로 시작하는 긴 글자가 나와요. 1년 동안 쓸 수 있어요.</p>' + code("irm https://claude.ai/install.ps1 | iex") + code("claude setup-token") + '<p class="s">맥은 첫 줄 대신 <code>curl -fsSL https://claude.ai/install.sh | bash</code></p></li>' +
    '<li><b>GitHub에 넣기</b>' + done(i.okAt || i.token) + '<p>저장소의 ' + (repo ? link(repo + "/settings/secrets/actions/new", "Settings › Secrets and variables › Actions › New repository secret") : "Settings › Secrets and variables › Actions › New repository secret") + '에서 이름에 아래 글자를, 값에 1번에서 나온 토큰을 넣고 저장해요.</p>' + code("CLAUDE_CODE_OAUTH_TOKEN") + '</li>' +
    '<li><b>제시간에 시작하게 하기</b>' + done(S && S.gh) + '<p>' + link(typeof atKeyUrl === "function" ? atKeyUrl() : "https://github.com/settings/personal-access-tokens/new", "GitHub 열쇠 만들기") + '에서 Only select repositories로 이 저장소만 고르고, 권한은 <b>Actions: Read and write</b> 하나만 줘요. 나온 값을 Vercel › Settings › Environment Variables에 아래 이름으로 넣고 Redeploy 해요. 매일 자동 작업과 앱 버튼이 이 열쇠로 바로 시작돼요.</p>' + code("GH_TOKEN") + '</li>' +
    '<li><b>확인</b>' + done(i.okAt) + '<p>' + (repo ? link(repo + "/actions/workflows/claude.yml", "GitHub Actions › Claude 실행기") : "GitHub Actions › Claude 실행기") + '에서 [Run workflow]를 한 번 누르면 1~2분 뒤 이 화면이 <b>연결됨</b>으로 바뀌어요.</p></li></ol><p class="d">토큰은 비밀번호와 같아요. 채팅이나 이 화면에 붙여 넣지 말고 GitHub와 Vercel에만 넣어 주세요. 연결을 끊으려면 GitHub에서 그 비밀값을 지우면 돼요.</p>';
}
function sbBind(box) {
  Array.prototype.forEach.call(box.querySelectorAll("[data-sbcp]"), function (b) { b.onclick = function () { chCopy(b.getAttribute("data-sbcp"), b); }; });
  var d = box.querySelector(".sbHow"), sm = d && d.querySelector("summary"); if (sm) sm.addEventListener("click", function () { SB.open = !d.open; });   // 저절로 펼쳐진 것은 기억하지 않는다
  var t = box.querySelector('[data-sb="test"]'); if (t) t.onclick = sbTest;
}
/* 연결 시험: 실행기를 켜면 켜지자마자 Claude에 짧게 한 번 묻는다 → 그 결과(연결됨 · 이유)를 기다려 보여 준다 */
function sbTest() {
  if (SB.busy) return; var before = Date.now(), re = function () { if (typeof atPaint === "function") atPaint(); }; SB.busy = true; SB.msg = "GitHub에서 실행기를 켜는 중이에요. 1~2분 걸려요."; re();
  var fin = function (m) { SB.busy = false; SB.msg = m || ""; re(); };
  sbApi({ wake: 1 }).then(function (j) {
    if (!j || !j.ok) return fin((j && j.msg) || "켜지 못했어요"); if (j.st === "alive") return sbLoad().then(function () { fin("실행기가 이미 켜져 있어요."); });
    var n = 0, loop = function () { sbLoad().then(function (S) { var i = (S && S.info) || {}; if (i.okAt > before) return fin("연결이 잘 돼 있어요."); if (i.err && i.err.at > before) return fin(""); if (++n > 30) return fin("4분이 지나도 소식이 없어요. GitHub Actions 화면에서 'Claude 실행기' 기록을 확인해 주세요."); setTimeout(loop, 8000); }); }; setTimeout(loop, 15000);
  }).catch(function (e) { fin("서버에 닿지 못했어요 — " + e.message); });
}

/* ---------- ④ Claude가 그린 카드(SVG) → 캔버스 ----------
   그림은 브라우저가 그리고, 글자는 앱 글꼴(Pretendard)로 다시 얹는다 — 글꼴이 바뀌거나 숫자가 뭉개지지 않는다.
   줄이 카드 밖으로 나가면 글자 크기를 줄여 맞춘다. 돌려주는 lines = 카드에 실제로 적힌 글(숫자 대조용) */
function smSvgCard(svg, W, H) {
  var doc = new DOMParser().parseFromString(svg, "image/svg+xml"), root = doc.documentElement; if (!root || root.nodeName !== "svg" || doc.getElementsByTagName("parsererror").length) return Promise.reject(new Error("그림 코드가 깨졌어요 — 다시 눌러 주세요"));
  var host = document.createElement("div"); host.style.cssText = "position:fixed;left:-9999px;top:0;width:" + W + "px;height:" + H + "px;visibility:hidden"; var live = document.importNode(root, true); live.setAttribute("width", W); live.setAttribute("height", H); host.appendChild(live); document.body.appendChild(host);
  var T = []; try { Array.prototype.forEach.call(live.querySelectorAll("text"), function (t) {
    var s = (t.textContent || "").replace(/\s+/g, " ").trim(); if (!s) return; var cs = getComputedStyle(t), m = t.getCTM ? t.getCTM() : null, at = function (n, d) { var v = parseFloat(t.getAttribute(n)); return isFinite(v) ? v : d; };
    var op = 1; for (var e = t; e && e !== live; e = e.parentNode) { var o = parseFloat(getComputedStyle(e).opacity); if (isFinite(o)) op *= o; }
    T.push({ s: s, x: at("x", 0) + at("dx", 0), y: at("y", 0) + at("dy", 0), fs: parseFloat(cs.fontSize) || 32, fw: cs.fontWeight || "700", fill: /^(none|url)/.test(cs.fill) ? "#ffffff" : cs.fill, al: { middle: "center", end: "right" }[cs.textAnchor] || "left", bl: /middle|central/.test(cs.dominantBaseline) ? "middle" : /hanging|text-before/.test(cs.dominantBaseline) ? "top" : "alphabetic", m: m, op: op }); t.parentNode.removeChild(t); }); } finally { host.remove(); }
  var src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(live));
  var fonts = (typeof fxFull === "function" ? fxFull() : Promise.resolve(false)).then(function (y) { return y || !document.fonts || !document.fonts.load ? null : document.fonts.load('700 40px "Pretendard Variable"', T.map(function (t) { return t.s; }).join("")); }).catch(function () {});
  return Promise.all([aiLoadImg(src), fonts]).then(function (r) {
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H; var g = cv.getContext("2d"), small = 0; g.drawImage(r[0], 0, 0, W, H);
    T.forEach(function (t) { g.save(); var a = t.m ? t.m.a : 1, d = t.m ? t.m.d : 1, x = t.m ? t.m.a * t.x + t.m.c * t.y + t.m.e : t.x, y = t.m ? t.m.b * t.x + t.m.d * t.y + t.m.f : t.y, fs = t.fs * Math.min(Math.abs(a), Math.abs(d)); g.globalAlpha = t.op; g.textAlign = t.al; g.textBaseline = t.bl; g.fillStyle = t.fill;
      var font = function (z) { g.font = t.fw + " " + z + "px " + CARD_FONT; return g.measureText(t.s).width; }, room = t.al === "left" ? W - 36 - x : t.al === "right" ? x - 36 : 2 * Math.min(x - 36, W - 36 - x), w = font(fs); if (room > 60 && w > room) { fs = Math.max(18, fs * room / w); font(fs); small++; } g.fillText(t.s, x, y); g.restore(); });
    return { cv: cv, lines: T.map(function (t) { return t.s; }), shrunk: small };
  });
}
(function () {
  var st = document.createElement("style"); st.textContent = [
    "#sbPill{position:fixed;right:18px;bottom:18px;z-index:100000;display:flex;align-items:center;gap:11px;max-width:calc(100vw - 24px);font:inherit;text-align:left;color:#fff;background:#0f1216;border:1px solid #2b313b;border-radius:14px;padding:11px 16px 11px 13px;cursor:pointer;box-shadow:0 8px 26px rgba(0,0,0,.28)}#sbPill i{flex:none;width:18px;height:18px;border-radius:50%;border:2.5px solid rgba(239,185,60,.28);border-top-color:#efb93c;animation:atSpin 1s linear infinite}#sbPill b{display:block;font-size:14.5px;white-space:nowrap}#sbPill small{display:block;font-size:12.5px;color:#b9c0cb;white-space:nowrap;font-variant-numeric:tabular-nums}#sbPill.min{padding:11px}#sbPill.min span{display:none}@media(max-width:800px){#sbPill{right:12px;bottom:calc(74px + env(safe-area-inset-bottom))}}@media(prefers-reduced-motion:reduce){#sbPill i{animation-duration:4s}}",
    ".sbSt{display:flex;gap:12px;align-items:flex-start}.sbSt>.i{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--card2);color:var(--muted)}.sbSt.load>.i svg{animation:atSpin 1.1s linear infinite}.sbSt>div{flex:1;min-width:0}.sbSt b{font-size:17px}.sbSt p{margin:3px 0 0;font-size:14px;line-height:1.55;color:var(--txt2);overflow-wrap:anywhere}.sbMsg{margin:12px 0 0;font-size:14px;line-height:1.55;color:var(--txt2);background:var(--soft);border-radius:10px;padding:10px 13px}",
    ".sbUse{list-style:none;margin:16px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px 24px}.sbUse li>div:first-child{display:flex;justify-content:space-between;align-items:baseline;font-size:14px;color:var(--txt2);margin-bottom:6px}.sbUse b{font-size:20px;font-weight:800;color:var(--txt);font-variant-numeric:tabular-nums}.sbUse .bar{position:relative;height:9px;border-radius:5px;background:var(--card2);overflow:hidden}.sbUse .bar i{display:block;height:100%;background:var(--ink)}[data-theme=dark] .sbUse .bar i{background:#efb93c}.sbUse .bar i.warn{background:var(--warn)}.sbUse .bar i.bad{background:var(--bad)}.sbUse .bar em{position:absolute;top:0;bottom:0;width:2px;background:var(--bad)}.sbUse small{display:block;margin-top:5px;font-size:13px;color:var(--sub)}.sbBox .d{margin:12px 0 0;font-size:13px;color:var(--sub);line-height:1.6}",
    ".sbBy{list-style:none;margin:14px 0 0;padding:10px 0 0;border-top:1px solid var(--line2)}.sbBy li{display:flex;justify-content:space-between;padding:5px 0;font-size:14px;color:var(--txt2)}.sbBy b{color:var(--txt);font-variant-numeric:tabular-nums}.sbHint{margin:14px 0 0;padding:11px 13px;border-radius:10px;background:var(--warnSoft);font-size:14px;line-height:1.55;color:var(--txt)}",
    ".sbHow{margin-top:16px;border-top:1px solid var(--line2);padding-top:13px}.sbHow summary{cursor:pointer;font-size:15px;font-weight:700}.sbSteps{margin:12px 0 0;padding:0;list-style:none;counter-reset:sb}.sbSteps>li{position:relative;padding:0 0 18px 38px;counter-increment:sb;font-size:15px}.sbSteps>li:before{content:counter(sb);position:absolute;left:0;top:-1px;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:var(--ink);color:#fff;font-size:13.5px;font-weight:800}[data-theme=dark] .sbSteps>li:before{background:#efb93c;color:#14161c}.sbSteps small{color:var(--sub);font-size:13px}.sbSteps em.ok{font-style:normal;font-size:13px;font-weight:700;color:var(--good);margin-left:4px}.sbSteps p{margin:4px 0 8px;font-size:14px;line-height:1.6;color:var(--txt2);overflow-wrap:anywhere}.sbSteps p.s{font-size:13px;color:var(--sub);margin:0}.sbSteps a{color:inherit;font-weight:700;text-underline-offset:3px}.sbCode{display:flex;align-items:center;gap:8px;margin:0 0 7px;background:var(--soft);border:1px solid var(--line);border-radius:9px;padding:5px 5px 5px 12px;max-width:520px}.sbCode code{flex:1;min-width:0;overflow-x:auto;white-space:nowrap;font-size:13.5px}.sbCode .wdBtn{flex:none;min-height:32px;padding:4px 11px;font-size:13px}",
    "@media(max-width:560px){.sbSt{flex-wrap:wrap}.sbSt .wdBtn{width:100%}}"
  ].join("\n"); document.head.appendChild(st);
})();
