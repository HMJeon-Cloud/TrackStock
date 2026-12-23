/* ============================================================ v17.00 자동 작업 · 오늘 결과
   사람이 매일 손으로 하던 순서를 그대로 한 번에 돈다 — 데이터 확인 → 국내 마감 자료 → 종가 2차 대조 → 시장·세계 정리 → 오늘 브리핑·편성 → 리포트 글 → 카드 그리기 → 업로드 글 → 검수 → 실적·구루.
   누가 돌리나: ① 깃허브 로봇(.github/workflows/daily.yml → scripts/robot.mjs)이 정해진 시각에 이 화면을 열고 atRun(slot)을 부른다  ② '오늘 결과' 화면의 [지금 실행]도 같은 함수
   원칙: 한 단계가 실패해도 다음 단계는 계속한다. 실패는 이유와 함께 그대로 남기고(지어내지 않음), 만들어진 것은 그대로 볼 수 있다. Claude는 API가 아니라 운영자의 구독으로 돈다(subx.js · api/_sub.js) — 사용 한도에 닿으면 이유를 남기고 다음 시각에 이어서 채운다.
   ============================================================ */
var AT = { run: null, today: null, hist: null, cfg: null, spend: null, loaded: false, err: "", alerts: [], img: {}, open: "" };
var AT_SLOT = { morning: { t: "아침", at: "매일 07:13", d: "미국 마감 · 시장·세계 정리 · 오늘 브리핑 · 카드" }, coin: { t: "코인", at: "매일 09:17", d: "코인 하루 마감 뒤 코인 카드" }, close: { t: "국내 마감", at: "평일 18:07", d: "국내 종가 · 수급 · 마감 카드" }, manual: { t: "직접 실행", at: "", d: "" } };
function atE(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function atDay() { return smKstDay(); }
function atHM(ms) { return ms ? new Date(ms + 9 * 3600e3).toISOString().slice(11, 16) : ""; }
function atMD(d) { return d ? (+d.slice(5, 7)) + "/" + (+d.slice(8, 10)) : "-"; }
function atPost(p) { return smDailyPost(Object.assign({ _op: "auto" }, p)); }
function atWait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function atUntil(fn, ms, step) { var t0 = Date.now(); return (function loop() { var v = null; try { v = fn(); } catch (e) {} if (v) return Promise.resolve(v); if (Date.now() - t0 > ms) return Promise.resolve(null); return atWait(step || 500).then(loop); })(); }
function atLimit(p, ms, what) { var tm; return Promise.race([p, new Promise(function (_, no) { tm = setTimeout(function () { no(new Error(what + " — " + Math.round(ms / 60000 * 10) / 10 + "분 안에 끝나지 않았어요")); }, ms); })]).finally(function () { clearTimeout(tm); }); }
/* 다시 해도 소용없는 이유(키 없음 · 상한)는 되풀이하지 않는다 */
function atHopeless(m) { return /상한|횟수|한도|토큰|TOKEN|모델을 부르지|KEY|키가 없|환경변수|운영자|GH_TOKEN|Claude 실행기/.test(String(m || "")); }

/* ---------- 단계 ---------- */
var AT_STEP = {
  boot: { t: "시세 읽기", lim: 120000, run: function () {
    return dataReady().then(function () { return briefState.recent || fetchRecent(); }).then(function (r) {
      if (!r || !r.symbols) throw new Error("서버에서 시세를 받지 못했어요"); briefState.recent = r; var uni = function (m) { return typeof dlUniLoad === "function" ? dlUniLoad(m).catch(function () { return null; }) : null; };
      return Promise.all([uni("us"), uni("kr"), typeof macroEnsure === "function" ? macroEnsure().catch(function () { return null; }) : null]);
    }).then(function () { opsCompute(); try { if (typeof renderChannel === "function") renderChannel(); } catch (e) {} return atUntil(function () { return chState.scen && chState.scen.length && chState.cmp; }, 25000); }).then(function (ok) { return { st: "ok", msg: Object.keys(briefState.recent.symbols).length + "종목" + (ok ? "" : " · 과거 국면 자료는 늦어 일부 카드가 빠질 수 있어요") }; });
  } },
  data: { t: "데이터 최신 확인", lim: 60000, run: function (R) {
    var want = R.slot === "coin" ? ["coin"] : R.slot === "close" ? ["kr"] : ["kr", "us", "coin"], nm = { kr: "국내", us: "미국", coin: "코인" }, bad = [], ok = [];
    var Ms = ["kr", "us", "coin"].map(function (m) { return dhMarket(m, briefState.recent); }); OPS.Ms = Ms; OPS.at = Date.now(); R.dates = {};
    Ms.forEach(function (M) { R.dates[M.mk] = M.date; if (want.indexOf(M.mk) < 0) return; if (M.level === "ok") ok.push(nm[M.mk] + " " + atMD(M.date)); else bad.push(nm[M.mk] + " " + atMD(M.date) + " — " + (M.err ? M.err : M.late ? atMD(M.exp) + " 장까지 있어야 하는데 늦어요" : M.off ? ((M.basis && M.basis.why) || "전체 시장 숫자가 맞지 않아요") : M.coinLate ? "어제 마감분이 아직 없어요" : (M.stale.length ? "늦은 종목 " + M.stale.length + "개 " : "") + (M.spike.length ? "급변 의심 " + M.spike.length + "개" : ""))); });
    if (R.slot === "close" && R.dates.kr && R.dates.kr < atDay()) { R.krOff = true; ok = []; bad = ["국내 " + atMD(R.dates.kr) + " — 오늘(" + atMD(atDay()) + ") 종가가 없어요. 휴장일이거나 야후 자료가 늦는 날이라 마감 카드는 만들지 않아요"]; }
    if (!bad.length) ["kr", "us", "coin", "all"].forEach(function (m) { if (typeof smFlowMark === "function") smFlowMark("data", m); });
    return { st: bad.length ? "warn" : "ok", msg: bad.concat(ok.length ? ["정상: " + ok.join(" · ")] : []).join(" / ") };
  } },
  krx: { t: "국내 마감 자료(수급·급등락)", lim: 90000, run: function (R) {
    if (R.krOff) return { st: "skip", msg: "오늘 국내 종가가 없어 건너뜀" };
    return krxLoad(true).then(function (j) { var why = typeof krxWhy === "function" ? krxWhy(j) : ""; return { st: why || (j.miss && j.miss.length) ? "warn" : "ok", msg: why || (j.miss && j.miss.length ? "일부만 받음 — " + j.miss.join(" / ").slice(0, 260) : atMD(j.tradeDay) + " 장 · 정상") }; });
  } },
  verify: { t: "종가 2차 대조(네이버)", lim: 60000, run: function () {
    return smVerifyRun(true).then(function (V) { if (!V || !V.items) return { st: "warn", msg: "네이버 응답이 없어 대조하지 못했어요" }; var b = V.items.filter(function (x) { return x.st === "warn"; }); return b.length ? { st: "bad", msg: "종가가 달라요: " + b.map(function (x) { return x.name + " 앱 " + x.app + " / 네이버 " + x.ref; }).join(", ") + " — 이 지수를 쓰는 카드는 확인하고 올리세요" } : { st: V.na ? "warn" : "ok", msg: V.na ? "일치 " + (V.items.length - V.na) + "개 · 확인 불가 " + V.na + "개" : "지수 " + V.items.length + "개 모두 일치" }; });
  } },
  world: { t: "시장 · 세계 현황 정리", lim: 2400000, ai: 1, run: function (R) {
    if (AT.cfg && AT.cfg.world === false) return { st: "skip", msg: "설정에서 꺼 둠" };
    return wdLoad().then(function (v) { if (v && !R.force) return { st: "ok", msg: "오늘 이미 만들었어요 — " + v.data.headline }; return wdRun(true).then(function (ok) { if (!ok) throw new Error(WD.err || "만들지 못했어요"); var c = (WD.d.chk || []).filter(function (x) { return x && x.length; }).length; return { st: c ? "warn" : "ok", msg: WD.d.data.headline + " · 시장 " + WD.d.data.market.length + " · 세계 " + WD.d.data.world.length + (c ? " · 앱 숫자와 다른 값이 있는 줄 " + c + "개(화면에 표시)" : "") }; }); });
  } },
  daily: { t: "오늘 브리핑 · 이슈 이유 · 카드 편성", lim: 2400000, ai: 1, run: function (R) {
    if (AT.cfg && AT.cfg.daily === false) return { st: "skip", msg: "설정에서 꺼 둠" };
    var sum = function (tag) { var F = smDailyFull(); if (!F) throw new Error("결과가 저장되지 않았어요"); var D = F.data || {}, bad = 0, c = F.chk || {}; (c.story || []).concat(c.issues || [], c.movers || []).forEach(function (x) { if (x && x.length) bad++; }); return { st: bad ? "warn" : "ok", msg: tag + "이슈 이유 " + (D.issues || []).filter(function (x) { return x.why; }).length + " · 카드 편성 " + (((F.plan || {}).picks) || []).length + " · 뉴스 " + (D.news || []).length + (bad ? " · 앱 숫자와 다른 값이 있는 문장 " + bad + "개(화면에 표시)" : "") }; };
    return smDailyFetch().then(function () { if (smDailyFull() && !R.force) return sum("오늘 이미 만들었어요 · "); AT.alerts = []; return smDailyRun(null).then(function (ok) { if (!ok) throw new Error((SM_DAILY.last && SM_DAILY.last.msg) || AT.alerts[0] || "만들지 못했어요"); return smDailyShare().then(function (s) { var o = sum(""); if (!s) { o.st = "warn"; o.msg += " · 서버 저장 실패(이 기기에만 있음)"; } return o; }); }); });
  } },
  report: { t: "리포트 글", lim: 2400000, ai: 1, run: function (R) {
    var n = AT.cfg ? +AT.cfg.report || 0 : 2; if (!n) return { st: "skip", msg: "설정에서 0건" };
    smSetMk("all", true); var P = oxPlan("all"), ids = (P.reps || []).slice(0, n), Q = []; try { Q = rpQuestions(); } catch (e) {} if (!ids.length) return { st: "warn", msg: "편성에 고른 리포트가 없어요" };
    R.reports = []; var fails = [];
    return ids.reduce(function (p, x) { return p.then(function () {
      var q = Q.filter(function (z) { return z.id === x.id; })[0]; if (!q && /^stock:/.test(x.id)) q = { id: x.id, kind: "stock", sym: x.id.slice(6), t: x.t }; if (!q) { fails.push((x.t || x.id) + ": 질문을 찾지 못함"); return; }
      return rpBuild(q).then(function (rp) { return (typeof rpExpertFetch === "function" ? rpExpertFetch(rp).then(function (E) { if (E) rp.exp = E; }).catch(function () {}) : Promise.resolve()).then(function () { return rpAiWrite(rp); }).then(function (ai) { rpAiSave(rp, ai); R.reports.push({ id: x.id, t: rp.title, head: (ai.out && ai.out.headline) || "", view: rp.view && rp.view.stance, bad: (ai.numBad || []).slice(0, 6) }); R.rp = R.rp || []; R.rp.push({ rp: rp, ai: ai }); }); }).catch(function (e) { fails.push((x.t || x.id) + ": " + e.message); });
    }); }, Promise.resolve()).then(function () { if (!R.reports.length) throw new Error(fails.join(" / ") || "만들지 못했어요"); return { st: fails.length ? "warn" : "ok", msg: R.reports.map(function (r) { return r.t; }).join(" · ") + (fails.length ? " / 못 만듦 — " + fails.join(" / ") : "") }; });
  } },
  cards: { t: "카드 그리기", lim: 1200000, run: function (R) { return atCards(R); } },
  copy: { t: "업로드 글 다듬기 · 검수", lim: 3000000, ai: 1, run: function (R) { return atCopy(R); } },
  follow: { t: "실적 팔로업", lim: 3900000, ai: 1, run: function () {
    if (AT.cfg && AT.cfg.follow === false) return { st: "skip", msg: "설정에서 꺼 둠" };
    var fp = function (p) { return smDailyPost(Object.assign({ _op: "follow" }, p)); };
    return fp({ status: 1 }).then(function (S) {
      if (!S || !S.ok) throw new Error((S && (S.msg || S.reason)) || "상태를 읽지 못했어요"); var due = (S.due || []).filter(function (x) { return !x.tried; }); if (!due.length) return { st: "ok", msg: "오늘 새로 반영할 실적이 없어요" + (S.plan && S.plan[0] ? " · 다음 " + S.plan[0].s + " " + (S.plan[0].day || "") : "") };
      if (AT.sub && AT.sub.via === "api" && AT.spend && AT.spend.max - AT.spend.usd < 4) return { st: "warn", msg: due.map(function (x) { return x.s; }).join(", ") + " 실적이 나왔지만 이번 달 비용 여유가 4달러보다 적어 받지 않았어요" };
      var s = due[0].s; return fp({ run: s }).then(function (j) { if (!j || !j.ok) throw new Error((j && (j.msg || j.reason)) || "시작하지 못했어요"); return atUntil2(function () { return fp({ status: 1 }).then(function (x) { if (x && x.running) return null; var r = (x && x.runs || [])[0]; return r && r.s === s && Date.now() - r.at < 1800000 ? r : null; }); }, j.later ? 20000 : 3600000, 15000); }).then(function (r) { if (!r) return { st: "warn", msg: s + " 실적을 받는 중이에요 — 실적 화면에서 이어서 확인하세요" }; return { st: r.ok ? "ok" : "bad", msg: s + " " + (r.ok ? "반영했어요" : "받지 못했어요 — " + (r.msg || "이유 없음")) + (due.length > 1 ? " · 남은 " + (due.length - 1) + "종목은 다음 날" : "") }; });
    });
  } },
  guru: { t: "구루 13F 자동 해석", lim: 40000, run: function () {
    if (AT.cfg && AT.cfg.guru === false) return { st: "skip", msg: "설정에서 꺼 둠" };
    return smDailyPost({ _op: "guru", jobstatus: 1 }).then(function (j) { if (j && j.cfg && j.cfg.auto) return { st: "ok", msg: "새 13F가 들어오면 그 사람만 자동으로 해석해요" }; return smDailyPost({ _op: "guru", jobcfg: { auto: true, what: "both" } }).then(function (k) { return k && k.ok !== false ? { st: "ok", msg: "자동 해석을 켰어요 — 새 13F가 들어오면 그 사람만 해석해요" } : { st: "warn", msg: "자동 해석을 켜지 못했어요" }; }); });
  } }
};
function atUntil2(fn, ms, step) { var t0 = Date.now(); return (function loop() { return fn().catch(function () { return null; }).then(function (v) { if (v) return v; if (Date.now() - t0 > ms) return null; return atWait(step).then(loop); }); })(); }
var AT_PLAN = { morning: ["boot", "data", "krx", "verify", "world", "daily", "report", "cards", "copy", "follow", "guru"], coin: ["boot", "data", "cards", "copy"], close: ["boot", "data", "krx", "verify", "cards", "copy"] };

/* ---------- 카드 ---------- */
function atDeckList(R) {
  var L = [], seen = {}, add = function (mk, ctx, t, why) { var k = mk + "|" + ctx; if (seen[k] || seen["all|" + ctx]) return; seen[k] = 1; L.push({ mk: mk, ctx: ctx, t: t, why: why || "" }); };
  var name = function (ctx) { var x = hubTopics().filter(function (y) { return y.ctx === ctx; })[0]; return x ? cPlain(x.t).replace(/^[^가-힣A-Za-z0-9]+/, "").replace(/\s*\((약 )?\d+장\)\s*$/, "") : ctx; };
  if (R.slot === "coin") { add("coin", "brief", "코인 하루 정리"); return L; }
  if (R.slot === "close") { if (R.krOff) return L; add("kr", "brief", "국내 마감 정리"); add("kr", "story:close", "마감 한 장"); add("kr", "story:kr-flow", "외국인 · 기관 수급"); add("kr", "story:sector", "관심 테마 · 큰 업종"); add("kr", "hub:daily", "국내 데일리"); return L; }
  if (typeof WD !== "undefined" && WD.d && WD.d.day === atDay()) add("all", "world", "시장 · 세계 현황");
  add("us", "brief", "미국 시장 정리"); add("all", "issues", "핵심 이슈 5"); add("us", "hub:daily", "미국 데일리"); if (smDailyFull()) add("all", "story:kr-news", "오늘의 주요 뉴스");
  var k = new Date(Date.now() + 9 * 3600e3), dow = k.getUTCDay(), dd = k.getUTCDate(), last = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() + 1, 0)).getUTCDate();
  if (dow === 0) add("all", "per:weekReview", "한 주 정리"); if (dow === 1) add("all", "per:weekPreview", "한 주 예상"); if (dd === last) add("all", "per:monthReview", "한 달 정리"); if (dd === 1) add("all", "per:monthPreview", "한 달 예상");
  var picks = []; try { picks = oxPlan("all").picks; } catch (e) {} if (!picks.length) { try { picks = hubToday(12); } catch (e) {} }   // 편성이 없으면 앱 점수순으로
  picks.filter(function (p) { return !/^(brief|channel|per:|mkbar|onepage|issues|world|div|disc|guru|ipo)/.test(p.ctx) && !seen["us|" + p.ctx]; }).slice(0, 6).forEach(function (p) { add("all", p.ctx, name(p.ctx), String(p.why || "").slice(0, 120)); });
  return L;
}
function atBuild(x, R) {   // 화면에 띄우지 않고 묶음을 그린다 → [{name, cv}]
  if (x.rp) { RP.cur = x.rp.rp; RP.ai = x.rp.ai; return hubFonts(function () { return rpDeck(x.rp.rp); }); }
  if (briefState.market !== x.mk) smSetMk(x.mk, true); try { briefState.issues = issuesCompute(briefState.recent, { market: x.mk, popular: briefState.popular }); } catch (e) {}
  if (typeof HUB !== "undefined") HUB.useToday = false; CARD_TXT = "";
  var S = hubSrc(x.ctx); return S ? Promise.resolve(S.prep()).then(function () { return hubFonts(S.build); }) : aiDeck(x.ctx).then(function (d) { CARD_TXT = ""; return aiDeck(x.ctx).then(function (e) { return e.list; }); });
}
function atCap(x, list) {   // 규칙으로 쓴 업로드 글(숫자는 앱 값 그대로)
  var V = []; try {
    if (x.ctx === "world") V = wdThreads(); else if (x.ctx === "brief") V = thrDaily(briefState.result, briefState.issues || [], list.map(function (i) { return i.name; }));
    else if (!x.rp) V = hubThreads(x.ctx, list); if (!V || !V.length) V = hubThreadsAuto(x.t, list, {});
  } catch (e) { try { V = hubThreadsAuto(x.t, list, {}); } catch (z) {} }
  var v = V && V[0]; return v ? { ig: v.ig || "", th: v.th || "", r1: v.r1 || "", r2: v.r2 || "" } : null;
}
function atJpeg(cv) { var u = cv.toDataURL("image/jpeg", 0.86), b = u.slice(u.indexOf(",") + 1); return b.length > 850000 ? cv.toDataURL("image/jpeg", 0.7).split(",")[1] : b; }
function atCards(R) {
  var L = atDeckList(R); (R.rp || []).forEach(function (r) { L.push({ mk: "all", ctx: "report:" + r.rp.id, t: r.rp.title, rp: r }); });
  if (!L.length) return { st: "skip", msg: "이번 시각에 만들 카드가 없어요" };
  R.decks = []; var fails = [], size0 = hubSize(), up = 0, lost = 0; if (size0 !== "post") cardSizeApply("post");
  return L.reduce(function (p, x) { return p.then(function () {
    return atLimit(atBuild(x, R), 90000, x.t).then(function (list) {
      if (!list || !list.length) throw new Error("데이터가 아직 없어요");
      var d = R.decks.length, D = { d: d, ctx: x.ctx, mk: x.mk, t: x.t, why: x.why || "", n: list.length, names: list.map(function (i) { return i.name; }), cap: atCap(x, list), txt: String(CARD_TXT || "").slice(0, 3500), up: 0 }; R.decks.push(D); AT.run.now = x.t;
      return list.reduce(function (q, it, i) { return q.then(function () { var b64 = atJpeg(it.cv); AT.img[[atDay(), R.slot, d, i].join(":")] = b64; return atPost({ img: { day: atDay(), slot: R.slot, d: d, i: i, b64: b64 } }).then(function (j) { if (j && j.ok) { D.up++; up++; } else lost++; }).catch(function () { lost++; }); }); }, Promise.resolve());
    }).catch(function (e) { fails.push(x.t + " — " + e.message); });
  }); }, Promise.resolve()).then(function () {
    if (size0 !== "post") cardSizeApply(size0); CARD_STYLE = "regular"; CARD_SERIES = ""; CARD_UNIT = ""; CARD_MKT = null; var n = R.decks.reduce(function (a, d) { return a + d.n; }, 0);
    if (!R.decks.length) throw new Error(fails.join(" / ") || "그리지 못했어요");
    return { st: fails.length || lost ? "warn" : "ok", msg: R.decks.length + "묶음 " + n + "장" + (lost ? " · 서버에 못 올린 " + lost + "장(이 기기에서 다시 그릴 수 있어요)" : "") + (fails.length ? " / 못 만든 묶음: " + fails.join(" / ") : "") };
  });
}
/* ---------- 업로드 글: 위에서부터 N개만 Claude로 다듬고, 숫자 대조 + 검수 ---------- */
function atCopy(R) {
  var n = AT.cfg ? +AT.cfg.copy || 0 : 3; if (R.slot !== "morning") n = Math.min(n, R.slot === "coin" ? 1 : 2); if (!n) return { st: "skip", msg: "설정에서 0건 — 규칙으로 쓴 글이 들어 있어요" };
  var L = (R.decks || []).filter(function (d) { return d.cap && !/^report:/.test(d.ctx); }).slice(0, n), ok = 0, warn = 0, stop = "", fails = []; if (!L.length) return { st: "skip", msg: "다듬을 글이 없어요" };
  return L.reduce(function (p, d) { return p.then(function () {
    if (stop) return; var c = d.cap, data = ["[인스타 규칙 글]", c.ig, "[스레드 본문]", c.th, "[답글1]", c.r1, "[답글2]", c.r2].join("\n");
    return smDailyPost({ _op: "copy", title: d.t, topic: d.mk === "coin" ? "코인" : "주식", data: data, lines: d.txt }).then(function (j) {
      if (!j || !j.ok || !j.variants || !j.variants.length) throw new Error((j && (j.msg || j.reason)) || "응답 없음"); var v = j.variants[0], src = data + "\n" + d.txt + "\n" + (j.added || []).join("\n");
      var odd = smNumCheck([v.ig, v.th, v.r1, v.r2].join("\n"), src); d.rule = c; d.cap = { ig: v.ig || c.ig, th: v.th || c.th, r1: v.r1 || c.r1, r2: v.r2 || c.r2, ai: 1, odd: odd.slice(0, 8), src: (j.sources || []).slice(0, 4) }; ok++;
      return smClaude("check", "[카드 글자 — 카드 이미지에 그려진 글자]\n" + d.txt + "\n\n[캡션]\n[인스타]\n" + d.cap.ig + "\n[스레드]\n" + d.cap.th + "\n[답글1]\n" + d.cap.r1 + "\n[답글2]\n" + d.cap.r2, { json: true, web: false }).then(function (k) { d.chk = (k.data.issues || []).slice(0, 6).map(function (x) { return { w: x.where || "", l: x.level || "", p: x.problem || "", f: x.fix || "" }; }); if (d.chk.length || odd.length) warn++; }).catch(function () { d.chk = null; });
    }).catch(function (e) { fails.push(d.t + " — " + e.message); if (atHopeless(e.message)) stop = e.message; });
  }); }, Promise.resolve()).then(function () { return { st: fails.length ? (ok ? "warn" : "bad") : warn ? "warn" : "ok", msg: "다듬은 글 " + ok + "개" + (warn ? " · 확인할 글 " + warn + "개" : "") + (fails.length ? " / " + (stop ? "여기서 멈춤 — " + stop : fails.join(" / ")) + " (규칙으로 쓴 글이 대신 들어 있어요)" : "") }; });
}
/* ---------- 실행 ---------- */
function atSlim(R) { var o = Object.assign({}, R); delete o.rp; delete o.now; o.decks = (R.decks || []).map(function (d) { var x = Object.assign({}, d); delete x.txt; delete x.rule; return x; }); return o; }
function atSave(R) { if (!AT.today || AT.today.day !== atDay()) AT.today = { day: atDay(), runs: {} }; AT.today.runs[R.slot] = Object.assign({ at: Date.now() }, atSlim(R)); return atPost({ log: { day: atDay(), slot: R.slot, run: atSlim(R) } }).then(function (j) { return !!(j && j.ok); }).catch(function () { return false; }); }
function atRun(slot, o) {
  o = o || {}; if (AT.run) return Promise.resolve(null); slot = AT_PLAN[slot] ? slot : "morning";
  var R = AT.run = { slot: slot, by: o.robot ? "robot" : "app", start: Date.now(), steps: [], decks: [], done: false, force: !!o.force }, al0 = window.alert; window.alert = function (m) { AT.alerts.push(String(m)); }; atPaint();
  var list = o.steps || AT_PLAN[slot], mk0 = typeof smMk === "function" ? smMk() : "all", stopAi = "";
  return atLoad(true).then(function () { return list.reduce(function (p, k) { return p.then(function () {
    var S = AT_STEP[k], t0 = Date.now(), row = { k: k, t: S.t, st: "run", msg: "", at: t0 }; R.steps.push(row); atPaint();
    var go = function () { return Promise.resolve().then(function () { return atLimit(Promise.resolve(S.run(R)), S.lim, S.t); }); };
    var first = S.ai && stopAi ? Promise.resolve({ st: "bad", msg: "앞 단계와 같은 이유로 건너뜀 — " + stopAi }) : go().catch(function (e) { if (k === "boot" || (S.ai && !atHopeless(e.message) && k !== "follow" && k !== "copy")) { row.retry = 1; return atWait(o.fast ? 50 : 20000).then(go); } throw e; });
    return first.catch(function (e) { if (S.ai && atHopeless(e.message)) stopAi = e.message; return { st: "bad", msg: e.message || "알 수 없는 이유" }; }).then(function (r) { row.st = r.st; row.msg = String(r.msg || "").slice(0, 700); row.ms = Date.now() - t0; atPaint(); return atSave(R).then(function () { if (k === "boot" && r.st === "bad") throw new Error("시세를 읽지 못해 멈춤"); }); });
  }); }, Promise.resolve()); }).catch(function (e) { R.stop = e.message; }).then(function () {
    R.done = true; R.end = Date.now(); if (typeof WD !== "undefined" && WD.d && WD.d.day === atDay()) R.head = WD.d.data.headline; var u0 = AT.spend ? AT.spend.usd : null;
    return atPost({ get: 1 }).then(function (j) { if (j && j.ok) { if (j.sub) { AT.sub = j.sub; if (typeof SB !== "undefined") SB.st = j.sub; } if (u0 != null && j.spend) R.usd = Math.max(0, +(j.spend.usd - u0).toFixed(3)); AT.spend = j.spend; AT.hist = j.hist; } }).catch(function () {}).then(function () { return atSave(R); });
  }).then(function (saved) { window.alert = al0; try { smSetMk(mk0, true); } catch (e) {} var out = atSlim(R); out.saved = saved; AT.run = null; atPaint(); return out; });
}
function atLoad(force) {
  if (AT.loaded && !force) return Promise.resolve(true);
  return atPost({ get: 1 }).then(function (j) { if (!j || !j.ok) throw new Error((j && (j.msg || j.reason)) || "서버 응답 없음"); AT.today = j.today; AT.hist = j.hist; AT.cfg = j.cfg; AT.spend = j.spend; AT.sub = j.sub || null; if (j.sub && typeof SB !== "undefined") SB.st = j.sub; AT.loaded = true; AT.err = ""; atMarkDone(); return true; }).catch(function (e) { AT.err = e.message; return false; });
}
/* 로봇이 만든 묶음을 이 기기의 '오늘 만든 것'에도 표시 → 작업실 진행 상황이 맞게 보인다 */
function atMarkDone() { try { var have = {}; hubDoneLoad().forEach(function (x) { have[x.ctx] = 1; }); var T = AT.today && AT.today.day === atDay() ? AT.today.runs : {}; Object.keys(T).forEach(function (s) { (T[s].decks || []).forEach(function (d) { if (!have[d.ctx]) { have[d.ctx] = 1; hubDoneAdd(d.ctx, d.t); } }); }); } catch (e) {} }
/* 작업실 맨 위: 자동 작업이 끝났으면 결과로 바로 */
function atBanner() {
  var root = document.getElementById("oxRoot"); if (!root) return; var old = root.querySelector(".atBan"); if (old) old.remove();
  var T = AT.today && AT.today.day === atDay() ? AT.today.runs : {}, ks = ["morning", "coin", "close"].filter(function (s) { return T[s] && T[s].done; }), n = 0, bad = 0; ks.forEach(function (s) { n += (T[s].decks || []).length; bad += atSum(T[s]).bad.length + (T[s].stop ? 1 : 0); });
  var d = document.createElement("button"); d.type = "button"; d.className = "atBan" + (bad ? " bad" : ks.length ? " ok" : ""); d.innerHTML = '<span class="i">' + atIc(bad ? "bad" : ks.length ? "ok" : "skip") + '</span><span><b>' + (ks.length ? "자동 작업 " + ks.map(function (s) { return AT_SLOT[s].t; }).join(" · ") + " 끝남 — 카드 " + n + "묶음" + (bad ? ", 실패 " + bad + "단계" : "") : "오늘 자동 작업 기록이 아직 없어요") + '</b><small>결과와 업로드 글은 오늘 결과에서 확인하세요</small></span><em>오늘 결과 보기</em>'; d.onclick = function () { shGo("auto"); };
  root.insertBefore(d, root.firstChild);
}
/* ---------- 화면: 오늘 결과 ---------- */
var AT_NM = { ok: "됨", warn: "확인", bad: "실패", skip: "건너뜀", run: "하는 중" };
function atIc(k) { return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ({ ok: '<path d="M5.5 12.5l4.2 4.2 8.8-9.4"/>', warn: '<path d="M12 6.5v7M12 17.4h.01"/>', bad: '<path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/>', skip: '<path d="M7 12h10"/>', run: '<path d="M12 4.5a7.500 7.500 0 1 0 7.500 7.500"/>' }[k] || "") + '</svg>'; }
function atNextTxt(slot) { var k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes(), at = { morning: 433, coin: 557, close: 1087 }[slot], wd = k.getUTCDay(); if (slot === "close" && (wd === 0 || wd === 6)) return "주말에는 쉬어요"; return m < at ? "오늘 " + AT_SLOT[slot].at.slice(-5) + "쯤 시작" : m < at + 150 ? "곧 시작하거나 돌고 있어요" : "아직 기록이 없어요"; }
function atSum(r) { var S = r.steps || []; return { ok: S.filter(function (x) { return x.st === "ok"; }).length, warn: S.filter(function (x) { return x.st === "warn"; }), bad: S.filter(function (x) { return x.st === "bad"; }) }; }
function atHtml() {
  var T = (AT.today && AT.today.day === atDay() && AT.today.runs) || {}, run = AT.run, h = "", order = ["morning", "coin", "close"], C = AT.cfg || {};
  h += '<div class="atTop"><div><h2>오늘 결과</h2><p>수집 · 정리 · 카드 · 글까지 자동으로 끝난 것을 여기서 확인만 하면 돼요</p></div><div class="atTopR"><button class="wdBtn" data-at="cfg">설정</button><button class="wdBtn on" data-at="run"' + (run ? " disabled" : "") + '>' + (run ? "실행하는 중" : "지금 실행") + '</button></div></div>';
  if (window.SM_MISS && SM_MISS.length) h += '<div class="wdErr"><b>저장소에 올라가지 않은 파일이 있어요</b> ' + atE(SM_MISS.join(", ")) + ' — 이 파일을 GitHub에 올려야 정리와 카드가 만들어져요</div>';
  if (AT.err) h += '<div class="wdErr"><b>기록을 불러오지 못했어요</b> ' + atE(AT.err) + '</div>';
  if (AT.open === "cfg") h += atCfgHtml(C);
  if (AT.open === "run" && !run) h += '<section class="atBox atPick"><h3>무엇을 지금 돌릴까요?</h3><div>' + order.map(function (s) { return '<button data-at="go:' + s + '"><b>' + AT_SLOT[s].t + '</b><span>' + AT_SLOT[s].d + '</span></button>'; }).join("") + '</div><label><input type="checkbox" data-atforce> 오늘 이미 만든 정리와 브리핑도 새로 만들기 (구독 사용량을 한 번 더 써요)</label><p>이 화면을 켜 둔 동안 돌아가요. 매일 자동 실행은 화면을 꺼도 됩니다.</p></section>';
  /* 아직 연결 전이거나 끊겼으면 맨 위에 */
  var setup = typeof sbState === "function" && SB.st && sbState(SB.st).setup; if (setup) h += sbCardHtml();
  /* 시각별 상태 */
  h += '<div class="atSlots">' + order.map(function (s) { var r = run && run.slot === s ? run : T[s], cls = "", tx = ""; if (!r) { cls = C[s] === false || C.on === false ? "off" : ""; tx = C[s] === false || C.on === false ? "꺼 둠" : atNextTxt(s); } else { var q = atSum(r); cls = !r.done ? "run" : q.bad.length || r.stop ? "bad" : q.warn.length ? "warn" : "ok"; tx = !r.done ? (Date.now() - (r.at || r.start) > 4200000 && r !== run ? "중간에 멈췄어요" : "하는 중 · " + atE((r.steps[r.steps.length - 1] || {}).t || "")) : atHM(r.end) + " 끝남" + (q.bad.length ? " · 실패 " + q.bad.length : "") + (q.warn.length ? " · 확인 " + q.warn.length : ""); }
    return '<div class="atSlot ' + cls + '"><span class="i">' + atIc(cls === "off" || !cls ? "skip" : cls) + '</span><div><b>' + AT_SLOT[s].t + '</b><small>' + AT_SLOT[s].at + '</small><p>' + tx + '</p></div></div>'; }).join("") + '</div>';
  if (run) h += '<section class="atBox"><h3>지금 하는 일</h3><ol class="atSteps">' + run.steps.map(atStepHtml).join("") + '</ol></section>';
  /* 확인할 것 */
  var iss = []; order.forEach(function (s) { var r = T[s]; if (!r || (run && run.slot === s)) return; var q = atSum(r); q.bad.concat(q.warn).forEach(function (x) { iss.push({ s: s, x: x }); }); if (r.stop) iss.push({ s: s, x: { st: "bad", t: "실행 중단", msg: r.stop } }); });
  var anyRun = order.some(function (s) { return T[s]; });
  if (anyRun) h += '<section class="atBox"><h3>확인할 것 ' + (iss.length ? '<em>' + iss.length + '</em>' : "") + '</h3>' + (iss.length ? '<ul class="atIss">' + iss.map(function (o) { return '<li class="' + o.x.st + '"><span class="i">' + atIc(o.x.st) + '</span><div><b>' + atE(o.x.t) + '</b><small>' + AT_SLOT[o.s].t + '</small><p>' + atE(o.x.msg) + '</p></div>' + (o.x.k ? '<button class="wdBtn" data-at="re:' + o.s + ":" + o.x.k + '"' + (run ? " disabled" : "") + '>다시</button>' : "") + '</li>'; }).join("") + '</ul>' : '<p class="atOkay">' + atIc("ok") + ' 모두 정상이에요. 카드만 골라서 올리면 됩니다.</p>') + '</section>';
  /* 오늘 한 문장 */
  var W = typeof WD !== "undefined" && WD.d && WD.d.day === atDay() ? WD.d.data : null; if (W) h += '<section class="wdHero atHead"><p class="wdMood ' + (/선호/.test(W.mood) ? "u" : /회피/.test(W.mood) ? "d" : "m") + '">' + (W.mood ? "<b>" + atE(W.mood) + "</b>" : "") + atE(W.moodWhy) + '</p><h3>' + atE(W.headline) + '</h3><button class="wdBtn" data-at="world">시장 · 세계 현황 읽기</button></section>';
  /* 카드 */
  var D = []; order.slice().reverse().concat(["manual"]).forEach(function (s) { var r = run && run.slot === s ? run : T[s]; (r && r.decks || []).forEach(function (d) { D.push({ s: s, d: d }); }); });
  if (D.length) { var post = oxPostLoad(); h += '<section class="atBox"><h3>완성된 카드 <small>' + D.length + "묶음 " + D.reduce(function (a, x) { return a + x.d.n; }, 0) + '장</small></h3><div class="atDecks">' + D.map(function (x) { var d = x.d, id = x.s + ":" + d.d, bad = (d.chk && d.chk.length || 0) + ((d.cap && d.cap.odd || []).length ? 1 : 0), pk = x.s + "/" + d.ctx;
    return '<article class="atDeck' + (post[pk] ? " done" : "") + '"><button class="cv" data-at="deck:' + id + '" aria-label="' + atE(d.t) + ' 열기"><img alt="" data-atimg="' + id + ':0"></button><div class="b"><small>' + AT_SLOT[x.s].t + " · " + ({ kr: "국내", us: "미국", coin: "코인", all: "전체" }[d.mk] || "") + " · " + d.n + '장</small><b>' + atE(d.t) + '</b>' + (bad ? '<p class="w">올리기 전 확인 ' + bad + '건</p>' : "") + '<label><input type="checkbox" data-atpost="' + atE(pk) + '"' + (post[pk] ? " checked" : "") + '> 올림</label></div></article>'; }).join("") + '</div></section>'; }
  else if (!run && AT.loaded) h += '<section class="atBox"><h3>완성된 카드</h3><p class="wdEmpty">' + (anyRun ? "오늘 만든 카드가 없어요. 위 '확인할 것'의 이유를 봐 주세요." : "아직 오늘 돌아간 작업이 없어요. 정해진 시각에 자동으로 시작하고, 위 [지금 실행]으로 바로 돌릴 수도 있어요.") + '</p></section>';
  /* 리포트 */
  var RL = []; order.forEach(function (s) { (T[s] && T[s].reports || []).forEach(function (r) { RL.push(r); }); }); if (RL.length) h += '<section class="atBox"><h3>오늘의 리포트</h3><ul class="atRep">' + RL.map(function (r) { return '<li><button data-at="rep:' + atE(r.id) + '"><b>' + atE(r.t) + '</b><span>' + atE([r.view, r.head].filter(Boolean).join(" · ")) + '</span>' + ((r.bad || []).length ? '<em>근거에 없는 숫자 ' + atE(r.bad.join(", ")) + '</em>' : "") + '</button></li>'; }).join("") + '</ul></section>';
  h += (setup ? "" : '<div class="wdGrid">' + (typeof sbCardHtml === "function" ? sbCardHtml() : "") + atHistHtml() + '</div>') + atCostHtml();
  if (anyRun) h += '<details class="atBox atAll"><summary>단계별 기록 전부 보기</summary>' + order.filter(function (s) { return T[s]; }).map(function (s) { return '<h4>' + AT_SLOT[s].t + ' <small>' + atHM(T[s].start) + "~" + (T[s].end ? atHM(T[s].end) : "") + (T[s].by === "robot" ? " · 자동" : " · 직접") + '</small></h4><ol class="atSteps">' + (T[s].steps || []).map(atStepHtml).join("") + '</ol>'; }).join("") + '</details>';
  return h;
}
function atStepHtml(x) { return '<li class="' + x.st + '"><span class="i">' + atIc(x.st) + '</span><div><b>' + atE(x.t) + '</b><em>' + AT_NM[x.st] + (x.ms > 1500 ? " · " + (x.ms > 90000 ? Math.round(x.ms / 60000) + "분" : Math.round(x.ms / 1000) + "초") : "") + '</em>' + (x.msg ? '<p>' + atE(x.msg) + '</p>' : "") + '</div></li>'; }
var AT_TASK = { world: "시장·세계 정리", daily: "오늘 브리핑", report: "리포트 글", copy: "업로드 글", check: "검수", analyst: "애널리스트 분석", inspect: "분석 재검토", why: "이슈 이유", anomaly: "데이터 원인", guruN: "구루 발언", guruA: "구루 해석", guruS: "구루 요약", brief: "해설", review: "직접 검토" };
function atCostHtml() {
  var S = AT.spend; if (!S || !(AT.sub && AT.sub.via === "api")) return "";   // 구독으로 돌면 API 비용 칸은 없다
   var p = S.max > 0 ? Math.min(100, S.usd / S.max * 100) : 100, by = {}; Object.keys(S.by || {}).forEach(function (k) { var n = AT_TASK[k] || (/^follow/.test(k) ? "실적 팔로업" : /^guru/.test(k) ? "구루" : "기타"); by[n] = (by[n] || 0) + S.by[k]; });
  var L = Object.keys(by).map(function (k) { return [k, by[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6);
  return '<section class="atBox atCost"><h3>이번 달 Claude 비용 <small>추정</small></h3><p class="n"><b>$' + S.usd.toFixed(2) + '</b> / 상한 $' + S.max + ' · ' + S.n + '번 호출</p><div class="bar"><i class="' + (p >= 90 ? "bad" : p >= 70 ? "warn" : "") + '" style="width:' + p.toFixed(1) + '%"></i></div>' + (L.length ? '<ul>' + L.map(function (x) { return '<li><span>' + x[0] + '</span><b>$' + x[1].toFixed(2) + '</b></li>'; }).join("") + '</ul>' : "") + '<p class="d">상한에 닿으면 새 Claude 작업을 멈추고 이유를 알려 줘요. 숫자 수집과 카드 그리기는 계속됩니다. 실제 청구 금액은 Claude 콘솔이 기준이에요.</p></section>';
}
function atHistHtml() {
  var H = (AT.hist || []).filter(function (d) { return d.runs && d.runs.length; }); if (!H.length) return "";
  return '<section class="atBox"><h3>지난 7일</h3><ul class="atHist">' + H.map(function (d) { return '<li><b>' + atMD(d.day) + '</b><div>' + ["morning", "coin", "close"].map(function (s) { var r = d.runs.filter(function (x) { return x.slot === s; })[0]; if (!r) return ""; var c = !r.done ? "bad" : r.bad.length ? "bad" : r.warn ? "warn" : "ok"; return '<span class="' + c + '" title="' + atE(r.bad.join(", ")) + '">' + atIc(c) + AT_SLOT[s].t + (r.bad.length ? " 실패 " + r.bad.length : "") + '</span>'; }).join("") + '</div><small>카드 ' + d.runs.reduce(function (a, r) { return a + r.decks; }, 0) + '묶음</small></li>'; }).join("") + '</ul></section>';
}
function atCfgHtml(C) {
  var sw = function (k, t, d) { return '<label class="sw"><input type="checkbox" data-atc="' + k + '"' + (C[k] !== false ? " checked" : "") + '><span><b>' + t + '</b><small>' + d + '</small></span></label>'; }, nm = function (k, t, d, u) { return '<label class="nm"><span><b>' + t + '</b><small>' + d + '</small></span><span><input type="number" min="0" data-atc="' + k + '" value="' + atE(C[k]) + '"> ' + u + '</span></label>'; };
  return '<section class="atBox atCfg"><h3>자동 작업 설정</h3><div class="g">' + sw("on", "매일 자동 실행", "끄면 정해진 시각에 아무 일도 하지 않아요") + sw("morning", "아침 07:13", AT_SLOT.morning.d) + sw("coin", "코인 09:17", AT_SLOT.coin.d) + sw("close", "국내 마감 18:07", AT_SLOT.close.d + " (평일)") + sw("world", "시장 · 세계 정리", "하루 한 번, Claude가 기사와 웹을 읽어요") + sw("daily", "오늘 브리핑 · 편성", "해설 · 이슈 이유 · 카드 고르기") + sw("follow", "실적 팔로업", "새 실적이 나온 날 하루 한 종목 (사용량을 가장 많이 써요)") + sw("guru", "구루 13F 해석", "새 13F가 들어온 사람만") + nm("report", "리포트 글", "아침에 자동으로 쓸 개수", "건") + nm("copy", "업로드 글 다듬기", "위에서부터 Claude로 다듬을 묶음", "개") + nm("weekMax", "주간 사용량 멈춤선", "구독 주간 사용량이 여기에 닿으면 자동 작업이 쉬어요. 나머지는 내가 쓸 몫", "%") + '<label class="nm"><span><b>모델</b><small>Opus가 가장 정확하고 사용량도 가장 많이 써요</small></span><span><select data-atc="model">' + [["opus56", "모두 Opus 5.6"], ["mix", "섞어 쓰기"], ["save", "아껴 쓰기"]].map(function (x) { return '<option value="' + x[0] + '"' + ((C.model || "opus56") === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + '</select></span></label><label class="nm"><span><b>연결 방식</b><small>API는 쓴 만큼 요금이 나가는 예비 길이에요</small></span><span><select data-atc="via">' + [["sub", "내 Claude (구독)"], ["api", "API (유료)"]].map(function (x) { return '<option value="' + x[0] + '"' + ((C.via || "sub") === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + '</select></span></label>' + (C.via === "api" ? nm("monthMax", "API 월 상한", "넘으면 새 작업을 멈춰요", "달러") : "") + '</div><div class="a"><button class="wdBtn on" data-at="cfgsave">저장</button><button class="wdBtn" data-at="cfg">닫기</button></div></section>';
}
function atImg(k) {   // k = slot:d:i → dataURL (메모리 → 서버)
  var key = atDay() + ":" + k; if (AT.img[key]) return Promise.resolve("data:image/jpeg;base64," + AT.img[key]); var p = k.split(":");
  return atPost({ imgget: { day: atDay(), slot: p[0], d: +p[1], i: +p[2] } }).then(function (j) { if (!j || !j.ok) return null; AT.img[key] = j.b64; return "data:image/jpeg;base64," + j.b64; }).catch(function () { return null; });
}
function atFind(id) { var p = id.split(":"), r = AT.run && AT.run.slot === p[0] ? AT.run : AT.today && AT.today.runs[p[0]]; return r ? (r.decks || [])[+p[1]] : null; }
function atOpenDeck(id) {
  var d = atFind(id), slot = id.split(":")[0]; if (!d) return; var w = document.createElement("div"), c = d.cap || {}, tx = [["인스타 글", c.ig], ["스레드 본문", c.th], ["답글 1", c.r1], ["답글 2", c.r2]].filter(function (x) { return x[1]; });
  var warn = (c.odd && c.odd.length ? ["앱 데이터에서 못 찾은 숫자: " + c.odd.join(", ")] : []).concat((d.chk || []).map(function (x) { return (x.l ? "[" + x.l + "] " : "") + (x.w ? x.w + " — " : "") + x.p + (x.f ? " → " + x.f : ""); }));
  w.innerHTML = '<div class="atM">' + (d.why ? '<p class="y">' + atE(d.why) + '</p>' : "") + '<div class="acts"><button class="wdBtn on" data-z>전부 저장 (ZIP)</button><button class="wdBtn" data-mk>작업대에서 고치기</button></div>' + (warn.length ? '<div class="wdErr m"><b>올리기 전에 확인하세요</b><ul>' + warn.map(function (x) { return "<li>" + atE(x) + "</li>"; }).join("") + '</ul></div>' : c.ai ? '<p class="k">글 속 숫자가 모두 앱 데이터와 맞고, 검수에서 걸린 것이 없어요.</p>' : "") + '<div class="strip">' + Array.apply(null, { length: d.n }).map(function (_, i) { return '<figure><img alt="' + atE((d.names || [])[i] || "") + '" data-atimg="' + id + ":" + i + '"><figcaption>' + (i + 1) + '</figcaption></figure>'; }).join("") + '</div>' + tx.map(function (x, i) { return '<div class="tx"><header><b>' + x[0] + '</b><button class="wdBtn" data-cp="' + i + '">복사</button></header><textarea readonly rows="' + Math.min(12, String(x[1]).split("\n").length + 1) + '">' + atE(x[1]) + '</textarea></div>'; }).join("") + '</div>';
  Array.prototype.forEach.call(w.querySelectorAll("[data-cp]"), function (b) { b.onclick = function () { chCopy(tx[+b.getAttribute("data-cp")][1], b); }; });
  w.querySelector("[data-mk]").onclick = function () { if (infoModal.close) infoModal.close(); if (/^report:/.test(d.ctx)) return opsAct(d.ctx); smSetMk(d.mk, true); hubTopic(d.ctx) ? (MK.sel = d.ctx, MK.tab = "work", navTo("onecard")) : navTo("onecard"); };
  w.querySelector("[data-z]").onclick = function () { var b = this; b.disabled = true; b.textContent = "모으는 중…"; Promise.all(Array.apply(null, { length: d.n }).map(function (_, i) { return atImg(id + ":" + i); })).then(function (U) { var miss = U.filter(function (u) { return !u; }).length, f = U.map(function (u, i) { return u ? { name: String(i + 1).padStart(2, "0") + "_" + String((d.names || [])[i] || "card").replace(/[^가-힣A-Za-z0-9_]/g, "") + ".jpg", data: dataUrlBytes(u) } : null; }).filter(Boolean); if (!f.length) throw new Error("저장된 카드가 없어요"); tx.forEach(function (x) { f.push({ name: x[0].replace(/\s/g, "") + ".txt", data: x[1] }); }); smZipDownload(f, "uphill_" + String(d.t).replace(/[^가-힣A-Za-z0-9]/g, "").slice(0, 14) + "_" + atDay().replace(/-/g, "") + ".zip"); smToast(miss ? miss + "장은 서버에 없어 빠졌어요" : "카드와 글을 저장했어요", miss ? "bad" : ""); }).catch(function (e) { smToast("저장하지 못했어요 — " + e.message + ". '작업대에서 고치기'로 다시 그릴 수 있어요", "bad"); }).then(function () { b.disabled = false; b.textContent = "전부 저장 (ZIP)"; }); };
  infoModal.open(d.t + " · " + d.n + "장", w); atImgs(w);
}
function atImgs(root) { Array.prototype.forEach.call(root.querySelectorAll("img[data-atimg]"), function (im) { if (im.src) return; atImg(im.getAttribute("data-atimg")).then(function (u) { if (u) im.src = u; else { var n = document.createElement("span"); n.className = "atNo"; n.textContent = "이미지 보관 기간이 지났어요"; if (im.parentNode) im.parentNode.replaceChild(n, im); } }); }); }
function atPaint() { if (typeof currentTab !== "undefined" && currentTab === "auto") renderAuto(); }
function renderAuto() {
  var box = document.getElementById("autoBody"); if (!box) return;
  if (!AT.loaded && !AT.loading) { AT.loading = true; Promise.all([atLoad(), typeof wdLoad === "function" ? wdLoad() : null]).then(function () { AT.loading = false; if (currentTab === "auto") renderAuto(); }); }
  box.innerHTML = atHtml(); atImgs(box); if (typeof sbBind === "function") sbBind(box);
  box.onclick = function (e) { var b = e.target.closest ? e.target.closest("[data-at]") : null; if (b && box.contains(b) && !b.disabled) atAct(b.getAttribute("data-at"), b, box); };
  Array.prototype.forEach.call(box.querySelectorAll("[data-atpost]"), function (c) { c.onchange = function () { oxPostSet(c.getAttribute("data-atpost"), c.checked); c.closest(".atDeck").classList.toggle("done", c.checked); }; });
}
function atAct(a, b, box) {
  if (a === "cfg" || a === "run") { AT.open = AT.open === a ? "" : a; return renderAuto(); }
  if (a.indexOf("go:") === 0) { var f = box.querySelector("[data-atforce]"); AT.open = ""; atRun(a.slice(3), { force: !!(f && f.checked) }); return; }
  if (a.indexOf("re:") === 0) { var p = a.split(":"), old = AT.today && AT.today.runs[p[1]]; atRedo(p[1], p[2], old); return; }
  if (a === "world") return shGo("world");
  if (a.indexOf("deck:") === 0) return atOpenDeck(a.slice(5));
  if (a.indexOf("rep:") === 0) return opsAct("report:" + a.slice(4), b);
  if (a === "cfgsave") { var c = {}; Array.prototype.forEach.call(box.querySelectorAll("[data-atc]"), function (i) { c[i.getAttribute("data-atc")] = i.type === "checkbox" ? i.checked : i.tagName === "SELECT" ? i.value : +i.value; }); b.disabled = true; atPost({ cfg: c }).then(function (j) { if (!j || !j.ok) throw new Error((j && j.reason) || "응답 없음"); AT.cfg = j.cfg; if (AT.spend) AT.spend.max = j.cfg.monthMax; if (AT.sub) { AT.sub.via = j.cfg.via; AT.sub.model = j.cfg.model; AT.sub.weekMax = j.cfg.weekMax; } AT.open = ""; smToast("설정을 저장했어요"); renderAuto(); }).catch(function (e) { b.disabled = false; smToast("저장하지 못했어요 — " + e.message, "bad"); }); }
}
/* 실패한 단계만 다시 — 그 단계와 준비 단계만 돌리고, 나머지 기록·카드는 그대로 둔다 */
function atRedo(slot, k, old) {
  var need = k === "copy" ? ["boot", "data", "cards", "copy"] : k === "boot" ? AT_PLAN[slot] : ["boot", "data", k], keep = old ? (old.steps || []).filter(function (x) { return need.indexOf(x.k) < 0; }) : [], decks = old && need.indexOf("cards") < 0 ? old.decks || [] : null, reps = old && k !== "report" ? old.reports : null;
  if (need.filter(function (x, i) { return need.indexOf(x) !== i; }).length) need = need.filter(function (x, i) { return need.indexOf(x) === i; });
  atRun(slot, { steps: need, force: k === "world" || k === "daily" }).then(function (r) { if (!r) return; var ord = AT_PLAN[slot], R = Object.assign({}, r, { steps: keep.concat(r.steps).sort(function (a, b) { return ord.indexOf(a.k) - ord.indexOf(b.k); }) }); if (decks) R.decks = decks; if (reps) R.reports = reps; delete R.saved; atSave(R).then(function () { atPaint(); }); });
}
(function () {
  if (typeof TABS === "undefined" || TABS.indexOf("auto") >= 0) return;
  TABS.push("auto"); if (typeof OWNER_TABS !== "undefined") OWNER_TABS.push("auto");
  var an = document.getElementById("tab-analyst"), d = document.createElement("div"); d.id = "tab-auto"; d.className = "hidden"; d.innerHTML = '<div id="autoBody" class="wdBody" data-own-head="1"></div>'; an.parentNode.insertBefore(d, an.nextSibling);
  var s0 = switchTab; switchTab = function (t) { if (t === "auto" && !(typeof isOwner === "function" && isOwner())) t = "home"; var r = s0.apply(this, arguments); try { if (t === "auto") { AT.loaded = AT.run ? AT.loaded : false; renderAuto(); } } catch (e) { console.warn(e); } return r; };
  if (typeof oxRender === "function") { var o0 = oxRender; oxRender = function () { var r = o0.apply(this, arguments); try { atBanner(); if (!AT.loaded && !AT.loading) { AT.loading = true; atLoad().then(function () { AT.loading = false; if (currentTab === "ops") atBanner(); }); } } catch (e) { console.warn(e); } return r; }; }
  var st = document.createElement("style"); st.textContent = [
    ".atBan{display:flex;align-items:center;gap:12px;width:100%;text-align:left;font:inherit;color:var(--txt);background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);padding:13px 16px;margin-bottom:14px;cursor:pointer}.atBan:hover{border-color:var(--muted)}.atBan .i{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--card2);color:var(--muted)}.atBan>span:nth-child(2){flex:1;min-width:0}.atBan b{display:block;font-size:15px}.atBan small{display:block;font-size:13px;color:var(--sub);margin-top:1px}.atBan em{font-style:normal;font-size:14px;font-weight:700;white-space:nowrap;text-decoration:underline;text-underline-offset:3px}",
    ".atTop{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap;margin:4px 0 16px}.atTop h2{margin:0;font-size:25px;font-weight:800;letter-spacing:-.5px}.atTop p{margin:5px 0 0;color:var(--sub);font-size:14px}.atTopR{display:flex;gap:8px}",
    ".atSlots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:16px}.atSlot{display:flex;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);padding:15px 16px;min-width:0}.atSlot b{font-size:16px;font-weight:800}.atSlot small{margin-left:8px;font-size:13px;color:var(--sub)}.atSlot p{margin:3px 0 0;font-size:14px;color:var(--txt2);line-height:1.45}.atBody .i,.atSlot .i,.atSteps .i,.atIss .i{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--card2);color:var(--muted)}.ok>.i{background:var(--goodSoft);color:var(--good)}.warn>.i{background:var(--warnSoft);color:var(--warn)}.bad>.i{background:var(--badSoft);color:var(--bad)}.run>.i{background:var(--runSoft);color:var(--run)}.run>.i svg{animation:atSpin 1.1s linear infinite}@keyframes atSpin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.run>.i svg{animation:none}}",
    ".atBox{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);padding:20px 22px;margin-bottom:16px;min-width:0}.atBox h3{margin:0 0 12px;font-size:18px;font-weight:800;letter-spacing:-.3px}.atBox h3 small{margin-left:8px;font-size:13.5px;font-weight:500;color:var(--sub)}.atBox h3 em{font-style:normal;color:var(--bad);margin-left:4px}.atOkay{display:flex;align-items:center;gap:8px;margin:0;color:var(--good);font-size:15px;font-weight:600}",
    ".atIss,.atSteps,.atRep,.atHist{list-style:none;margin:0;padding:0}.atIss li,.atSteps li{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid var(--line2)}.atIss li:first-child,.atSteps li:first-child{border-top:0;padding-top:2px}.atIss li>div,.atSteps li>div{flex:1;min-width:0}.atIss b,.atSteps b{font-size:15.5px}.atIss small{margin-left:8px;color:var(--sub);font-size:13px}.atIss p,.atSteps p{margin:3px 0 0;font-size:14px;line-height:1.55;color:var(--txt2);overflow-wrap:anywhere}.atSteps em{font-style:normal;margin-left:9px;font-size:13px;color:var(--sub)}.atHead .wdBtn{background:transparent;border-color:#4a515d;color:#fff}",
    ".atDecks{display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));gap:18px 14px}.atDeck{min-width:0}.atDeck .cv{display:block;width:100%;aspect-ratio:4/5;padding:0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--card2);cursor:pointer}.atDeck .cv img{width:100%;height:100%;object-fit:cover;display:block}.atDeck .cv:hover{border-color:var(--muted)}.atDeck .b{padding:9px 2px 0}.atDeck small{display:block;font-size:12.5px;color:var(--sub)}.atDeck b{display:block;font-size:15px;line-height:1.4;margin-top:2px;word-break:keep-all}.atDeck .w{margin:4px 0 0;font-size:13px;color:var(--warn);font-weight:700}.atDeck label{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;color:var(--txt2);min-height:34px;cursor:pointer}.atDeck.done .cv{opacity:.45}.atNo{display:grid;place-items:center;height:100%;min-height:120px;font-size:13px;color:var(--sub);padding:10px;text-align:center}",
    ".atRep button{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:none;border:0;border-top:1px solid var(--line2);padding:13px 2px;cursor:pointer}.atRep li:first-child button{border-top:0}.atRep b{display:block;font-size:15.5px}.atRep span{display:block;font-size:14px;color:var(--sub);margin-top:2px}.atRep em{display:block;font-style:normal;font-size:13px;color:var(--warn);margin-top:2px}.atRep button:hover b{text-decoration:underline;text-underline-offset:3px}",
    ".atCost .n{margin:0 0 10px;font-size:15px;color:var(--txt2)}.atCost .n b{font-size:27px;font-weight:800;color:var(--txt);letter-spacing:-.5px;font-variant-numeric:tabular-nums}.atCost .bar{height:10px;border-radius:5px;background:var(--card2);overflow:hidden}.atCost .bar i{display:block;height:100%;background:var(--ink)}[data-theme=dark] .atCost .bar i{background:#efb93c}.atCost .bar i.warn{background:var(--warn)}.atCost .bar i.bad{background:var(--bad)}.atCost ul{list-style:none;margin:14px 0 0;padding:0}.atCost li{display:flex;justify-content:space-between;padding:6px 0;font-size:14px;color:var(--txt2)}.atCost li b{font-variant-numeric:tabular-nums;color:var(--txt)}.atCost .d{margin:10px 0 0;font-size:13px;color:var(--sub);line-height:1.6}",
    ".atHist li{display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line2);font-size:14px}.atHist li:first-child{border-top:0}.atHist div{display:flex;flex-wrap:wrap;gap:4px 14px}.atHist span{display:inline-flex;align-items:center;gap:4px;color:var(--good)}.atHist span.warn{color:var(--warn)}.atHist span.bad{color:var(--bad)}.atHist small{color:var(--sub);font-size:13px;white-space:nowrap}",
    ".atPick>div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.atPick button{font:inherit;text-align:left;border:1px solid var(--line);background:var(--soft);color:var(--txt);border-radius:10px;padding:14px;cursor:pointer}.atPick button:hover{border-color:var(--ink)}.atPick button b{display:block;font-size:16px}.atPick button span{display:block;font-size:13px;color:var(--sub);margin-top:3px;line-height:1.45}.atPick label{display:flex;gap:8px;align-items:center;margin-top:12px;font-size:14px}.atPick p{margin:8px 0 0;font-size:13px;color:var(--sub)}",
    ".atCfg .g{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:4px 26px}.atCfg label{display:flex;gap:11px;align-items:flex-start;padding:11px 0;border-top:1px solid var(--line2);cursor:pointer}.atCfg label b{display:block;font-size:15px}.atCfg label small{display:block;font-size:13px;color:var(--sub);line-height:1.45;margin-top:1px}.atCfg .nm{justify-content:space-between;align-items:center}.atCfg .nm input{width:78px;font:inherit;font-size:15px;text-align:right;min-height:38px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--txt);padding:4px 8px}.atCfg .nm>span:last-child{white-space:nowrap;flex:none}.atCfg .nm small{font-weight:400}.atCfg .nm select{font:inherit;font-size:14.5px;min-height:38px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--txt);padding:4px 8px}.atCfg input[type=checkbox]{width:19px;height:19px;margin-top:2px;flex:none;accent-color:#14161c}[data-theme=dark] .atCfg input[type=checkbox]{accent-color:#efb93c}.atCfg .a{display:flex;gap:8px;margin-top:14px}",
    ".atAll summary{cursor:pointer;font-size:15px;font-weight:700}.atAll h4{margin:18px 0 8px;font-size:15.5px}.atAll h4 small{font-weight:500;color:var(--sub);margin-left:6px}.atM .y{margin:0 0 12px;color:var(--sub);font-size:14px;line-height:1.55}.atM .k{color:var(--good);font-size:14px;margin:12px 0}.atM .acts{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}.atM .strip{display:flex;gap:10px;overflow-x:auto;padding:4px 0 12px;scroll-snap-type:x proximity}.atM figure{margin:0;flex:0 0 min(300px,74vw);scroll-snap-align:start}.atM figure img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:10px;border:1px solid var(--line);background:var(--card2);display:block}.atM figcaption{font-size:13px;color:var(--sub);text-align:center;padding-top:4px}.atM .tx{margin-top:14px}.atM .tx header{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.atM .tx textarea{width:100%;box-sizing:border-box;font:inherit;font-size:14.5px;line-height:1.6;border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--soft);color:var(--txt);resize:vertical}.atM .wdErr ul{margin:6px 0 0;padding-left:18px}",
    "@media(max-width:800px){.atSlots,.atPick>div{grid-template-columns:minmax(0,1fr)}}@media(max-width:560px){.atBan em{display:none}.atBox{padding:16px 15px}.atDecks{grid-template-columns:repeat(2,minmax(0,1fr))}.atTopR{width:100%}.atTopR .wdBtn{flex:1}.atIss li{flex-wrap:wrap}.atHist li{grid-template-columns:44px minmax(0,1fr)}.atHist small{grid-column:2}}"
  ].join("\n"); document.head.appendChild(st);
})();
