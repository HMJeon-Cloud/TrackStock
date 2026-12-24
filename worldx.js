/* ============================================================ v17.00 시장 · 세계 현황 — 매일 핵심만, 어려운 말은 바로 밑에 쉬운 설명
   만드는 법: 앱 숫자(지수·환율·금리·원자재·코인) + 네이버 기사(주제별) → Claude 작업 'world' 한 번(웹 검색으로 확인) → 하루치 저장(cfg:world:<날짜>, 지난 날도 다시 볼 수 있음)
   보여 주는 것: 오늘 한 문장 · 시장 5 · 세계 이슈 5~7 · 서로 어떻게 이어지나 · 어려운 말 풀이 · 앞으로 볼 것 → 같은 내용으로 카드 묶음(ctx: world)
   실패하면 지어내지 않고 이유를 보여 주며, 지난 정리를 날짜와 함께 그대로 보여 준다. 앱 숫자와 다른 숫자는 '확인' 표시를 붙인다.
   ============================================================ */
var WD = { d: null, day: "", busy: false, err: "", days: null, tried: false };
var WD_SYMS = [["^KS11", "코스피"], ["^KQ11", "코스닥"], ["^GSPC", "S&P500"], ["^IXIC", "나스닥"], ["^DJI", "다우"], ["^N225", "일본 닛케이"], ["^HSI", "홍콩 항셍"], ["^VIX", "공포지수 VIX"], ["KRW=X", "달러/원"], ["JPYKRW=X", "엔/원"], ["DX-Y.NYB", "달러지수"], ["TLT", "미국 장기채 ETF"], ["GLD", "금 ETF"], ["USO", "원유 ETF"], ["BTC-USD", "비트코인"], ["ETH-USD", "이더리움"], ["005930.KS", "삼성전자"], ["000660.KS", "SK하이닉스"], ["NVDA", "엔비디아"]];
var WD_NEWS = [["market", "main", "국내 증시"], ["market", "world", "미국 증시"], ["market", "fx", "환율"], ["market", "rate", "금리"], ["market", "coin", "코인"], ["stock", "국제유가 OPEC", "유가"], ["stock", "중국 경기 부양책", "중국"], ["stock", "관세 협상 미국", "관세"], ["stock", "반도체 업황 HBM", "반도체"], ["stock", "일본은행 엔화", "일본"], ["stock", "유럽중앙은행 ECB", "유럽"], ["stock", "외국인 순매수 코스피", "수급"], ["stock", "지정학 리스크 증시", "지정학"]];
function wdE(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function wdDay() { return new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); }   // v18.02 하루는 한국 오전 6시에 바뀐다(autox.js atDay와 같음)
function wdUrl(u) { return /^https?:\/\//.test(String(u || "")) ? String(u) : ""; }
function wdNews() {
  return Promise.all(WD_NEWS.map(function (n) {
    var q = n[0] === "market" ? "type=market&cat=" + n[1] : "type=stock&q=" + encodeURIComponent(n[1]);
    return fetch("/api/news?" + q).then(function (r) { return r.json(); }).then(function (j) { return ((j && j.items) || []).slice(0, 6).map(function (x) { return { g: n[2], t: x.title || "", p: x.press || "", d: String(x.desc || "").slice(0, 120), time: x.time || "", u: x.url || x.link || "" }; }); }).catch(function () { return []; });
  })).then(function (a) { var seen = {}, out = []; a.forEach(function (L) { L.forEach(function (x) { var k = x.t.replace(/\s+/g, "").slice(0, 22); if (!k || seen[k]) return; seen[k] = 1; out.push(x); }); }); return out; });
}
function wdNums() {
  var pc = function (x) { return x == null || !isFinite(x) ? "-" : cPct(x); }, L = [];
  WD_SYMS.forEach(function (s) { var S = typeof nbStat === "function" ? nbStat(s[0]) : null; if (!S || S.last == null) return; var d = nbRecent().symbols[s[0]], t = d.t[d.t.length - 1]; L.push("- " + s[1] + " " + cPrice(s[0], S.last) + " · 하루 " + pc(S.ret1) + " · 5일 " + pc(S.ret5) + " · 1개월 " + pc(S.m1) + " · 52주 고점 대비 " + pc(S.vsHi) + (t ? " · " + cDate(t * 1000) + " 기준" : "")); });
  return L;
}
function wdInput(news) {
  var L = ["[시장 숫자 — 앱 계산 · 종가]"].concat(wdNums());
  try { ["kr", "us"].forEach(function (m) { var F = smMkFrame(m), t = F && F.R && (F.R.uniTemp || F.R.temp), th = F && F.R && F.R.themes || []; if (t && isFinite(t.upPct)) L.push("- " + (m === "kr" ? "국내" : "미국") + " 오른 종목 " + Math.round(t.upPct * 100) + "% · 20일선 위 " + Math.round(t.abovePct * 100) + "%" + (th.length > 2 ? " · 강한 업종 " + th.slice(0, 3).map(function (x) { return x.name + " " + cPct(x.ret); }).join(", ") + " · 약한 업종 " + th.slice(-2).map(function (x) { return x.name + " " + cPct(x.ret); }).join(", ") : "")); }); } catch (e) {}
  try { if (typeof macSer === "function") { var mm = [["bok", "한국 기준금리"], ["fed", "미국 기준금리"], ["us10y", "미국 10년물 금리"]].map(function (k) { var S = macSer(k[0]); return S && S.v.length ? k[1] + " " + S.v[S.v.length - 1] + "%" : null; }).filter(Boolean); if (mm.length) L.push("- " + mm.join(" · ")); } } catch (e) {}
  try { var K = typeof krxData === "function" ? krxData() : null, iv = K && K.index && K.index.kospi; if (iv && iv.foreign != null) L.push("- 코스피 수급(" + K.tradeDay + ") 외국인 " + krxEok(iv.foreign) + " · 기관 " + krxEok(iv.inst) + " · 개인 " + krxEok(iv.indiv)); } catch (e) {}
  L.push("", "[후보 기사 — 네이버 검색]"); if (news.length) news.slice(0, 60).forEach(function (n) { L.push("- [" + n.g + "] " + n.t + (n.p ? " (" + n.p + (n.time ? " · " + n.time : "") + ")" : "") + (n.d ? " — " + n.d : "") + (n.u ? " " + n.u : "")); }); else L.push("(기사를 받지 못함 — 웹 검색으로만)");
  try { var ev = typeof pubUpcoming === "function" ? pubUpcoming(8) : []; if (ev.length) { L.push("", "[다가오는 일정]"); ev.slice(0, 12).forEach(function (e) { L.push("- " + e.d + " " + cPlain(e.t) + (e.n ? " — " + e.n : "")); }); } } catch (e) {}
  return L.join("\n");
}
function wdClean(D) {
  var s = function (x, n) { return String(x == null ? "" : x).replace(/\s+/g, " ").trim().slice(0, n || 160); };
  if (!D || typeof D !== "object") return null;
  var o = { headline: s(D.headline, 90), mood: /선호|회피|중립/.test(D.mood) ? s(D.mood, 10) : "", moodWhy: s(D.moodWhy, 110), calm: s(D.calm, 110), link: (D.link || []).map(function (x) { return s(x, 140); }).filter(Boolean).slice(0, 4) };
  o.market = (D.market || []).filter(function (x) { return x && x.k && x.line; }).slice(0, 6).map(function (x) { return { k: s(x.k, 16), line: s(x.line), why: s(x.why), so: s(x.so), easy: s(x.easy), conf: s(x.conf, 2), src: s(x.src, 40), url: wdUrl(x.url) }; });
  o.world = (D.world || []).filter(function (x) { return x && x.title && x.what; }).slice(0, 8).map(function (x) { return { area: s(x.area, 8), title: s(x.title, 60), what: s(x.what, 200), why: s(x.why, 200), easy: s(x.easy, 180), watch: s(x.watch, 120), impact: s(x.impact, 2), dir: s(x.dir, 6), assets: (x.assets || []).map(function (a) { return s(a, 16); }).filter(Boolean).slice(0, 4), date: s(x.date, 12), conf: s(x.conf, 2), src: s(x.src, 40), url: wdUrl(x.url) }; });
  o.terms = (D.terms || []).filter(function (x) { return x && x.t && x.easy; }).slice(0, 8).map(function (x) { return { t: s(x.t, 24), easy: s(x.easy, 140), ex: s(x.ex, 140) }; });
  o.next = (D.next || []).filter(function (x) { return x && x.what; }).slice(0, 6).map(function (x) { return { when: s(x.when, 16), what: s(x.what, 80), why: s(x.why, 120) }; });
  return o.headline && o.market.length >= 2 ? o : null;
}
/* 만들기: 성공하면 true. 이미 오늘 것이 있으면 다시 부르지 않는다(force 제외) */
function wdRun(force) {
  if (WD.busy) return WD.busy; if (!force && WD.d && WD.d.day === wdDay()) return Promise.resolve(true);
  WD.err = ""; var input = "";
  var warm = nbRecent() ? Promise.resolve() : fetchRecent().then(function (r) { if (r && r.symbols && !briefState.recent) briefState.recent = r; });
  WD.busy = Promise.all([warm.then(wdNews), typeof macroEnsure === "function" ? macroEnsure().catch(function () { return null; }) : null]).then(function (a) { if (!nbRecent()) throw new Error("시세를 아직 읽지 못했어요"); input = wdInput(a[0]); WD.newsN = a[0].length; return smClaude("world", input, { json: true, resume: true }); })
    .then(function (j) {
      var D = wdClean(j.data); if (!D) throw new Error("답에 꼭 필요한 칸(한 문장 · 시장)이 없어요");
      /* 이름 표기 차이(달러/원 ↔ 원/달러, 금 ↔ 금 ETF)로 잘못 걸리지 않게 맞춘 뒤 대조 */
      var nz = function (t) { return String(t).replace(/달러\/원|원\/달러/g, "달러원").replace(/엔\/원/g, "엔화원").replace(/ (ETF|VIX)(?= )/g, ""); }, nin = nz(input), chk = D.market.map(function (x) { return smNumCheck(nz(x.line), nin); });
      WD.d = { day: wdDay(), at: Date.now(), model: j.model, usd: j.usd || 0, data: D, chk: chk, newsN: WD.newsN, sources: (j.sources || []).slice(0, 12), searches: (j.searches || []).length }; WD.day = WD.d.day;
      try { localStorage.setItem("sm.world", JSON.stringify(WD.d)); } catch (e) {}
      return typeof smKvPut === "function" ? smKvPut("cfg:world:" + WD.d.day, WD.d).then(function (ok) { WD.saved = ok; return true; }) : true;
    })
    .catch(function (e) { WD.err = e.message || "알 수 없는 이유"; return false; })
    .then(function (ok) { WD.busy = false; if (typeof currentTab !== "undefined" && currentTab === "world") renderWorld(); return ok; });
  return WD.busy;
}
function wdLoad(day) {
  day = day || wdDay(); if (WD.d && WD.d.day === day) return Promise.resolve(WD.d);
  try { var c = JSON.parse(localStorage.getItem("sm.world") || "null"); if (c && c.day === day && c.data) { WD.d = c; WD.day = day; return Promise.resolve(c); } } catch (e) {}
  return (typeof smKvGet === "function" ? smKvGet("cfg:world:" + day) : Promise.resolve(null)).then(function (v) { if (v && v.data) { WD.d = v; WD.day = day; return v; } return null; });
}
/* 오늘 것이 없으면 최근 7일 안의 마지막 정리를 찾는다 */
function wdLatest() {
  var i = 0, next = function () { if (i > 7) return Promise.resolve(null); var d = new Date(Date.now() + 3 * 3600e3 - i * 86400e3).toISOString().slice(0, 10); i++; return wdLoad(d).then(function (v) { return v || next(); }); };
  return next();
}
/* ---------- 화면 ---------- */
function wdTermHtml(text, T, used) {   // 본문 속 어려운 말에 점선 밑줄 — 누르면 뜻
  var h = wdE(text); (T || []).slice().sort(function (a, b) { return b.t.length - a.t.length; }).forEach(function (t, k) { var nm = wdE(t.t.replace(/\s*\(.*\)$/, "")); if (nm.length < 2 || used[nm]) return; var i = h.indexOf(nm); if (i < 0 || /<[^>]*$/.test(h.slice(0, i))) return; used[nm] = 1; h = h.slice(0, i) + '<button type="button" class="wdT" data-wdt="' + wdE(t.t) + '">' + nm + '</button>' + h.slice(i + nm.length); });
  return h;
}
function wdDirCls(d) { return /호재/.test(d) ? "u" : /악재/.test(d) ? "d" : "m"; }
function wdHtml() {
  var R = WD.d, D = R && R.data, today = wdDay(), own = typeof isOwner === "function" && isOwner(), h = '<div class="wdTop"><div><h2>시장 · 세계 현황</h2><p>오늘 시장과 세계에서 일어난 일을 핵심만 · 어려운 말은 바로 밑에 풀어서</p></div><div class="wdTopR">';
  if (R) { var i = 0, ds = []; for (i = 0; i < 7; i++) ds.push(new Date(Date.now() + 9 * 3600e3 - i * 86400e3).toISOString().slice(0, 10)); h += '<label class="wdDaySel"><span>날짜</span><select data-wdday>' + ds.map(function (x) { return '<option value="' + x + '"' + (x === R.day ? " selected" : "") + '>' + (+x.slice(5, 7)) + "월 " + (+x.slice(8)) + "일" + (x === today ? " (오늘)" : "") + '</option>'; }).join("") + '</select></label>'; }
  if (own) h += '<button class="wdBtn" data-wdrun' + (WD.busy ? " disabled" : "") + '>' + (WD.busy ? "정리하는 중… 1~3분" : R && R.day === today ? "지금 다시 정리" : "오늘 것 지금 만들기") + '</button>' + (D ? '<button class="wdBtn on" data-wdcard>카드로 만들기</button>' : ""); h += '</div></div>';
  if (WD.err) h += '<div class="wdErr"><b>정리하지 못했어요</b> ' + wdE(WD.err) + (R ? " — 아래는 " + (+R.day.slice(5, 7)) + "월 " + (+R.day.slice(8)) + "일에 정리한 내용이에요." : "") + '</div>';
  else if (R && R.day !== today && WD.day !== R.day) h += '<div class="wdErr m">오늘 정리는 아직 없어요. 아래는 ' + (+R.day.slice(5, 7)) + "월 " + (+R.day.slice(8)) + '일 내용이에요.</div>';
  if (!D) return h + '<div class="wdEmpty">' + (WD.busy ? "기사와 숫자를 읽고 있어요. 다른 화면에 다녀와도 이어져요." : WD.tried ? "아직 정리한 내용이 없어요. 매일 아침 자동으로 만들어지고, 지금 바로 만들 수도 있어요." : "불러오는 중…") + '</div>';
  var used = {}, T = D.terms, mc = /선호/.test(D.mood) ? "u" : /회피/.test(D.mood) ? "d" : "m";
  h += '<section class="wdHero"><p class="wdMood ' + mc + '">' + (D.mood ? "<b>" + wdE(D.mood) + "</b>" : "") + wdE(D.moodWhy) + '</p><h3>' + wdE(D.headline) + '</h3><div class="wdNums">' + wdNumHtml() + '</div></section>';
  h += '<div class="wdGrid"><section class="wdSec"><h4>시장현황</h4>' + D.market.map(function (x, k) { var bad = R.chk && R.chk[k] || [];
    return '<article class="wdM"><b class="k">' + wdE(x.k) + '</b><div><p class="l">' + wdTermHtml(x.line, T, used) + '</p>' + (x.why ? '<p><i>왜</i>' + wdTermHtml(x.why, T, used) + '</p>' : "") + (x.so ? '<p><i>내 계좌엔</i>' + wdTermHtml(x.so, T, used) + '</p>' : "") + (x.easy ? '<p class="e"><i>쉽게</i>' + wdE(x.easy) + '</p>' : "") + (bad.length ? '<p class="c">앱 숫자에서 못 찾은 값: ' + wdE(bad.join(", ")) + ' — 확인하고 쓰세요</p>' : "") + wdSrc(x) + '</div></article>'; }).join("") + '</section>';
  h += '<section class="wdSec"><h4>세계현황<small>시장에 영향이 큰 순서</small></h4>' + (D.world.length ? D.world.map(function (x) { return '<article class="wdW"><header><span class="ar">' + wdE(x.area) + '</span><b>' + wdE(x.title) + '</b><span class="dr ' + wdDirCls(x.dir) + '">' + wdE(x.dir || "엇갈림") + (x.impact ? " · 영향 " + wdE(x.impact) : "") + '</span></header><p>' + wdTermHtml(x.what, T, used) + '</p>' + (x.why ? '<p><i>왜 중요</i>' + wdTermHtml(x.why, T, used) + '</p>' : "") + (x.easy ? '<p class="e"><i>쉽게</i>' + wdE(x.easy) + '</p>' : "") + (x.watch ? '<p><i>다음</i>' + wdE(x.watch) + '</p>' : "") + (x.assets.length ? '<p class="as">' + x.assets.map(function (a) { return "<span>" + wdE(a) + "</span>"; }).join("") + '</p>' : "") + wdSrc(x) + '</article>'; }).join("") : '<div class="wdEmpty">확인된 큰 일이 없어요.</div>') + '</section></div>';
  if (D.link.length) h += '<section class="wdSec wdLink"><h4>서로 어떻게 이어지나</h4><ol>' + D.link.map(function (x) { return "<li>" + wdTermHtml(x, T, used) + "</li>"; }).join("") + '</ol></section>';
  h += '<div class="wdGrid">' + (T.length ? '<section class="wdSec" id="wdTerms"><h4>어려운 말 풀이</h4><dl>' + T.map(function (t) { return '<div data-wdtd="' + wdE(t.t) + '"><dt>' + wdE(t.t) + '</dt><dd>' + wdE(t.easy) + (t.ex ? '<small>' + wdE(t.ex) + '</small>' : "") + '</dd></div>'; }).join("") + '</dl></section>' : "") + (D.next.length ? '<section class="wdSec"><h4>앞으로 볼 것</h4><ul class="wdNx">' + D.next.map(function (x) { return '<li><b>' + wdE(x.when) + '</b><div>' + wdE(x.what) + (x.why ? '<small>' + wdE(x.why) + '</small>' : "") + '</div></li>'; }).join("") + '</ul></section>' : "") + '</div>';
  if (D.calm) h += '<p class="wdCalm">' + wdE(D.calm) + '</p>';
  h += '<p class="wdFoot">' + new Date(R.at + 9 * 3600e3).toISOString().slice(11, 16) + ' 정리 · 네이버 기사 ' + (R.newsN || 0) + '건과 웹 검색 ' + (R.searches || 0) + '회를 읽음 · AI가 정리한 내용이라 중요한 판단 전에는 출처를 확인하세요 · 투자 권유가 아니에요</p>' + (R.sources && R.sources.length ? '<details class="wdSrcs"><summary>읽은 자료 ' + R.sources.length + '개</summary><ul>' + R.sources.map(function (s) { return wdUrl(s.u) ? '<li><a href="' + wdE(s.u) + '" target="_blank" rel="noopener">' + wdE(s.t || s.u) + '</a></li>' : ""; }).join("") + '</ul></details>' : "");
  return h;
}
function wdSrc(x) { return x.src ? '<p class="s">' + (x.url ? '<a href="' + wdE(x.url) + '" target="_blank" rel="noopener">' + wdE(x.src) + '</a>' : wdE(x.src)) + (x.date ? " · " + wdE(x.date) : "") + (x.conf ? " · 확인 정도 " + wdE(x.conf) : "") + '</p>' : ""; }
function wdNumHtml() { return ["^KS11", "^GSPC", "^IXIC", "KRW=X", "^VIX", "GLD", "USO", "BTC-USD"].map(function (s) { var S = typeof nbStat === "function" ? nbStat(s) : null, nm = (WD_SYMS.filter(function (x) { return x[0] === s; })[0] || [])[1]; if (!S || S.last == null) return ""; return '<div><small>' + wdE(nm.replace(" ETF", "")) + '</small><b class="' + (S.ret1 > 0 ? "up" : S.ret1 < 0 ? "down" : "") + '">' + cPct(S.ret1) + '</b><span>' + wdE(cPrice(s, S.last)) + '</span></div>'; }).join(""); }
function renderWorld() {
  var box = document.getElementById("worldBody"); if (!box) return;
  var warm = nbRecent() ? null : fetchRecent().then(function (r) { if (r && r.symbols && !briefState.recent) briefState.recent = r; });
  box.innerHTML = wdHtml();
  if (!WD.tried) { WD.tried = true; wdLatest().then(function () { if (currentTab === "world") renderWorld(); }); }
  if (warm) warm.then(function () { if (currentTab === "world") { var n = box.querySelector(".wdNums"); if (n) n.innerHTML = wdNumHtml(); } });
  var b = box.querySelector("[data-wdrun]"); if (b) b.onclick = function () { wdRun(true); renderWorld(); };
  var c = box.querySelector("[data-wdcard]"); if (c) c.onclick = function () { hubFonts(function () { return wdDeck(); }).then(function (l) { hubShow("시장 · 세계 현황", l, { modal: true, ctx: "world", thr: wdThreads() }); }).catch(function (e) { smToast("카드를 만들지 못했어요: " + e.message, "bad"); }); };
  var s = box.querySelector("[data-wdday]"); if (s) s.onchange = function () { var d = s.value; WD.err = ""; wdLoad(d).then(function (v) { WD.day = d; if (!v) { WD.err = (+d.slice(5, 7)) + "월 " + (+d.slice(8)) + "일에 만든 정리가 없어요"; } renderWorld(); }); };
  Array.prototype.forEach.call(box.querySelectorAll("[data-wdt]"), function (t) { t.onclick = function () { var k = t.getAttribute("data-wdt"), x = (WD.d.data.terms || []).filter(function (y) { return y.t === k; })[0], n = t.nextElementSibling; if (n && n.classList.contains("wdTip")) { n.remove(); return; } if (!x) return; var e = document.createElement("span"); e.className = "wdTip"; e.textContent = x.easy; t.insertAdjacentElement("afterend", e); }; });
}
/* ---------- 카드 묶음 (ctx: world) ---------- */
function wdDeck() {
  var R = WD.d, D = R && R.data; if (!D) return [];
  var day = +R.day.slice(5, 7) + "월 " + +R.day.slice(8) + "일", foot = "StockMind 집계 · 네이버 뉴스 · 웹 공개 자료 · AI 정리 · " + day, ok = function (x) { return x.conf !== "하"; };
  var nums = ["^KS11", "^KQ11", "^GSPC", "^IXIC", "KRW=X", "GLD", "USO", "BTC-USD"].map(function (s) { var S = nbStat(s), nm = (WD_SYMS.filter(function (x) { return x[0] === s; })[0] || [])[1]; return S && S.last != null ? [cPrice(s, S.last), nm.replace(" ETF", ""), cPct(S.ret1), S.ret1 > 0 ? NB_C.up : S.ret1 < 0 ? NB_C.down : NB_INK, ""] : null; }).filter(Boolean), srt = nums.slice().sort(function (a, b) { return Math.abs(ulNum(b[2])) - Math.abs(ulNum(a[2])); });
  var pages = !srt.length ? [] : [{ name: "숫자", top: srt[0] ? ["하루 동안 가장 크게 움직인 건", "[[" + srt[0][1] + " " + srt[0][2] + "]]"] : ["오늘의 시장 숫자"], title: "시장현황 — 하루 등락", sub: "종가 기준 · 시장마다 마감 시각이 달라요", kind: "rows", data: srt }];
  D.market.filter(ok).forEach(function (x, k) { if (R.chk && R.chk[k] && R.chk[k].length) return; if (k > 1 && !x.why) return; pages.push({ name: x.k, top: [x.line], title: x.k, sub: "", kind: "text", data: { paras: [x.why || x.so].concat(x.why && x.so ? ["■ " + x.so] : []), after: x.easy ? ["쉽게 말하면", x.easy] : null } }); });
  pages = pages.slice(0, 4);
  D.world.filter(ok).slice(0, 4).forEach(function (x) { pages.push({ name: x.area + "이슈", top: [x.area + ", [[" + x.title + "]]"], title: "세계현황 · " + x.area, sub: [x.dir ? x.dir : "", x.impact ? "시장 영향 " + x.impact : "", x.src ? x.src + (x.date ? " " + x.date : "") : ""].filter(Boolean).join(" · "), kind: "text", data: { paras: [x.what].concat(x.why ? ["■ " + x.why] : [], x.watch ? ["■ 다음에 볼 것: " + x.watch] : []), after: x.easy ? ["쉽게 말하면", x.easy] : null } }); });
  if (D.terms.length >= 3) pages.push({ name: "용어", top: ["뉴스가 어려운 건", "[[이 말들]] 때문이다"], title: "오늘 나온 어려운 말", sub: "한 줄로 풀었어요", kind: "text", data: { paras: [D.terms[0].t + ": " + D.terms[0].easy].concat(D.terms.slice(1, 5).map(function (t) { return "■ " + t.t + ": " + t.easy; })) } });
  return hubDraw({ small: day + " 시장 · 세계 현황", hook: [D.headline], lead: D.world.slice(0, 3).map(function (x) { return x.area + "  " + x.title; }), art: { kind: "bars", data: srt.slice(0, 6).map(function (r) { return { l: r[1], v: ulNum(r[2]), txt: r[2] }; }) }, pages: pages, recap: D.world.filter(ok).slice(0, 3).map(function (x) { return x.area + ", " + x.title; }), close: [D.calm || "오늘 가장 신경 쓰인 소식은 뭐였나요?", ["저장해 두고 내일 이어서 보세요."]], foot: foot });
}
function wdThreads() {
  var D = WD.d && WD.d.data; if (!D || typeof thrCompose !== "function") return [];
  var c = thrCompose({ hook: D.headline, summary: D.market.slice(0, 3).map(function (x) { return x.line; }).concat(D.world.slice(0, 2).map(function (x) { return x.area + ": " + x.title; })), insights: D.link.slice(0, 2), cardList: [], question: "오늘 가장 신경 쓰인 소식은 뭐였나요?", tags: ["우상향연구소", "오늘의증시", "경제뉴스", "주식초보"], foot: "종가 기준 · 공개 자료 정리 · 투자 권유 아님" });
  return [{ label: "오늘 정리", th: c.th, r1: c.r1, r2: c.r2, ig: c.ig }];
}
(function () {
  /* 탭 등록(본질·변수 화면과 같은 방법) */
  if (typeof TABS === "undefined" || TABS.indexOf("world") >= 0) return;
  TABS.push("world"); if (typeof OWNER_TABS !== "undefined") OWNER_TABS.push("world");
  var an = document.getElementById("tab-analyst"), d = document.createElement("div"); d.id = "tab-world"; d.className = "hidden"; d.innerHTML = '<div id="worldBody" class="wdBody" data-own-head="1"></div>'; an.parentNode.insertBefore(d, an.nextSibling);
  var s0 = switchTab; switchTab = function (t) { if (t === "world" && !(typeof isOwner === "function" && isOwner())) t = "home"; var r = s0.apply(this, arguments); try { if (t === "world") renderWorld(); } catch (e) { console.warn(e); } return r; };
  /* 카드 작업대 주제로 넣기 */
  if (typeof hubTopics === "function") { var h0 = hubTopics; hubTopics = function () { var L = h0.apply(this, arguments); if (WD.d && WD.d.day === wdDay() && !L.some(function (x) { return x.ctx === "world"; })) L.unshift({ ctx: "world", g: "오늘 시장", t: "🌐 시장 · 세계 현황", d: "오늘 한 문장 · 시장 5 · 세계 이슈 · 어려운 말 풀이", score: function () { return { s: 9, why: "오늘 새로 정리한 내용" }; } }); return L; }; }
  if (typeof hubSrc === "function") { var c0 = hubSrc; hubSrc = function (ctx) { return ctx === "world" ? { prep: function () { return wdLoad(); }, build: wdDeck } : c0.apply(this, arguments); }; }
  var st = document.createElement("style"); st.textContent = [
    ".wdBody{max-width:1240px;margin:0 auto;color:var(--txt)}.wdTop{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin:4px 0 16px}.wdTop h2{margin:0;font-size:25px;font-weight:800;letter-spacing:-.5px}.wdTop p{margin:5px 0 0;color:var(--sub);font-size:14px}.wdTopR{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",
    ".wdBtn{font:inherit;font-size:14px;font-weight:700;min-height:40px;padding:8px 15px;border-radius:var(--r-ctl);border:1px solid var(--line);background:var(--card);color:var(--txt);cursor:pointer;white-space:nowrap}.wdBtn:hover{border-color:var(--muted)}.wdBtn.on{background:var(--ink);border-color:var(--ink);color:#fff}.wdBtn:disabled{opacity:.6;cursor:default}[data-theme=dark] .wdBtn.on{background:#efb93c;border-color:#efb93c;color:#0f1216}.wdDaySel{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--sub)}.wdDaySel select{font:inherit;font-size:14px;min-height:40px;padding:6px 10px;border-radius:var(--r-ctl);border:1px solid var(--line);background:var(--card);color:var(--txt)}",
    ".wdErr{background:var(--badSoft);color:var(--bad);border-radius:var(--r-card);padding:12px 16px;font-size:14px;margin:0 0 14px;line-height:1.55}.wdErr.m{background:var(--warnSoft);color:var(--warn)}.wdEmpty{padding:34px 16px;text-align:center;color:var(--sub);font-size:15px;line-height:1.6}",
    ".wdHero{background:#0f1216;color:#fff;border-radius:var(--r-card);padding:24px 26px 20px;margin-bottom:16px}.wdHero h3{margin:10px 0 20px;font-size:clamp(23px,3vw,34px);line-height:1.32;font-weight:800;letter-spacing:-.8px;color:#fff;word-break:keep-all}.wdMood{margin:0;font-size:14.5px;color:#b7bcc6;line-height:1.5}.wdMood b{display:inline-block;margin-right:10px;padding:3px 10px;border-radius:6px;background:#2b303a;color:#fff;font-weight:700}.wdMood.u b{background:#e0322b}.wdMood.d b{background:#1f5fe0}",
    ".wdNums{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px 14px;border-top:1px solid #2b303a;padding-top:14px}.wdNums small{display:block;color:#8d939d;font-size:12.5px;white-space:nowrap}.wdNums b{display:block;font-size:18px;font-weight:800;font-variant-numeric:tabular-nums;color:#fff}.wdNums b.up{color:#ff6a5f}.wdNums b.down{color:#6fa0ff}.wdNums span{font-size:12.5px;color:#8d939d;font-variant-numeric:tabular-nums}",
    ".wdGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}.wdSec{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);padding:20px 22px;margin-bottom:16px;min-width:0}.wdSec h4{margin:0 0 6px;font-size:18px;font-weight:800;letter-spacing:-.3px}.wdSec h4 small{margin-left:8px;font-size:13px;font-weight:500;color:var(--sub)}.wdSec p{margin:7px 0 0;font-size:15px;line-height:1.62;color:var(--txt2);word-break:keep-all;overflow-wrap:anywhere}.wdSec p>i{font-style:normal;font-weight:700;font-size:13px;color:var(--sub);margin-right:9px}",
    ".wdM{display:grid;grid-template-columns:92px minmax(0,1fr);gap:4px 14px;padding:15px 0;border-top:1px solid var(--line2)}.wdM:first-of-type{border-top:0}.wdM .k{font-size:14px;font-weight:700;color:var(--txt);padding-top:2px}.wdM .l{margin:0;font-size:16.5px;font-weight:700;color:var(--txt);line-height:1.5}.wdSec .e{background:var(--goldSoft);color:var(--txt);border-radius:8px;padding:9px 12px}.wdSec .e>i{color:var(--goldInk)}.wdSec .c{color:var(--warn);font-size:13px}.wdSec .s{font-size:12.5px;color:var(--muted)}.wdSec .s a{color:var(--sub);text-decoration:underline;text-underline-offset:3px}",
    ".wdW{padding:16px 0;border-top:1px solid var(--line2)}.wdW:first-of-type{border-top:0}.wdW header{display:flex;align-items:baseline;gap:9px;flex-wrap:wrap}.wdW header b{font-size:16.5px;font-weight:800;line-height:1.45}.wdW .ar{font-size:13px;font-weight:700;color:var(--goldInk)}.wdW .dr{margin-left:auto;font-size:13px;font-weight:700;color:var(--sub);white-space:nowrap}.wdW .dr.u{color:var(--up)}.wdW .dr.d{color:var(--down)}.wdW .as{display:flex;gap:6px;flex-wrap:wrap}.wdW .as span{font-size:13px;background:var(--card2);border-radius:6px;padding:3px 9px;color:var(--txt2)}",
    ".wdLink ol{margin:6px 0 0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}.wdLink li{background:var(--soft);border-radius:10px;padding:13px 15px;font-size:15px;line-height:1.6;word-break:keep-all}.wdSec dl{margin:4px 0 0}.wdSec dl>div{padding:12px 0;border-top:1px solid var(--line2)}.wdSec dl>div:first-child{border-top:0}.wdSec dt{font-weight:800;font-size:15.5px}.wdSec dd{margin:3px 0 0;font-size:15px;line-height:1.6;color:var(--txt2)}.wdSec dd small,.wdNx small{display:block;color:var(--sub);font-size:13.5px;margin-top:2px;line-height:1.5}",
    ".wdNx{list-style:none;margin:4px 0 0;padding:0}.wdNx li{display:grid;grid-template-columns:92px minmax(0,1fr);gap:12px;padding:12px 0;border-top:1px solid var(--line2);font-size:15px;line-height:1.5}.wdNx li:first-child{border-top:0}.wdT{font:inherit;color:inherit;background:none;border:0;border-bottom:2px dotted var(--gold);padding:0;cursor:help}.wdTip{display:block;background:var(--ink);color:#fff;border-radius:8px;padding:8px 12px;margin:6px 0;font-size:14px;font-weight:500;line-height:1.5}[data-theme=dark] .wdTip{background:#2b303a}",
    ".wdCalm{margin:2px 0 16px;padding:16px 20px;border-radius:var(--r-card);background:var(--goldSoft);font-size:16px;font-weight:700;line-height:1.55;color:var(--txt)}.wdFoot{font-size:13px;color:var(--sub);line-height:1.6;margin:0 0 8px}.wdSrcs{font-size:13px;color:var(--sub);margin-bottom:20px}.wdSrcs li{margin:5px 0}.wdSrcs a{color:var(--txt2)}",
    "@media(max-width:1000px){.wdGrid{grid-template-columns:minmax(0,1fr);gap:0}.wdNums{grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}}@media(max-width:560px){.wdSec{padding:16px 15px}.wdHero{padding:20px 17px 17px}.wdM{grid-template-columns:minmax(0,1fr)}.wdNums b{font-size:16px}.wdW .dr{margin-left:0;width:100%}.wdNx li{grid-template-columns:76px minmax(0,1fr)}.wdTopR{width:100%}.wdTopR .wdBtn{flex:1}}"
  ].join("\n"); document.head.appendChild(st);
})();
