/* ============================================================ v17.00 자동 작업 · 오늘 결과
   사람이 매일 손으로 하던 순서를 그대로 한 번에 돈다 — 데이터 확인 → 국내 마감 자료 → 종가 2차 대조 → 시장·세계 정리 → 오늘 브리핑·편성 → 리포트 글 → 카드 그리기 → 업로드 글 → 검수 → (v18.00 deepx.js) 순위·본질·종목 분석·일정·구루·실적.
   누가 돌리나: ① 깃허브 로봇(.github/workflows/daily.yml → scripts/robot.mjs)이 정해진 시각에 이 화면을 열고 atRun(slot)을 부른다  ② '오늘 결과' 화면의 [지금 실행]도 같은 함수
   원칙: 한 단계가 실패해도 다음 단계는 계속한다. 실패는 이유와 함께 그대로 남기고(지어내지 않음), 만들어진 것은 그대로 볼 수 있다. Claude는 API가 아니라 운영자의 구독으로 돈다(subx.js · api/_sub.js) — 사용 한도에 닿으면 이유를 남기고 다음 시각에 이어서 채운다.
   ============================================================ */
var AT = { run: null, today: null, last: {}, due: [], kick: null, hist: null, cfg: null, loaded: false, err: "", alerts: [], img: {}, open: "" };
var AT_SLOT = { morning: { t: "아침", at: "매일 07시대", d: "미국 마감 · 시장·세계 정리 · 오늘 브리핑 · 카드" }, coin: { t: "코인", at: "매일 09시대", d: "코인 하루 마감 뒤 코인 카드" }, close: { t: "국내 마감", at: "평일 18시대", d: "국내 종가 · 수급 · 마감 카드" }, manual: { t: "직접 실행", at: "", d: "" } };
function atE(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function atDay() { return new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); }   // v18.02 하루는 한국 오전 6시에 바뀐다(서버 api/_tick.js와 같음) — 밤에 늦게 끝난 작업이 다음 날 것으로 적히지 않고, 자정에 화면이 비지 않게
function atRunsT() { return (AT.today && AT.today.day === atDay() && AT.today.runs) || {}; }
/* 화면에 보일 기록: 오늘 카드가 나왔으면 오늘 것, 아직이면 가장 최근에 나온 날 것(old) */
function atShown(s) { var r = AT.run && AT.run.slot === s ? AT.run : atRunsT()[s] || null, l = AT.last && AT.last[s]; return (r && (r.decks || []).length) || !l || l.day === atDay() ? { r: r, day: atDay(), old: false } : { r: l.run, day: l.day, old: true }; }
function atKo(d) { return (+d.slice(5, 7)) + "월 " + (+d.slice(8, 10)) + "일"; }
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
      return rpBuild(q).then(function (rp) { return (typeof rpExpertFetch === "function" ? rpExpertFetch(rp).then(function (E) { if (E) rp.exp = E; }).catch(function () {}) : Promise.resolve()).then(function () { return rpAiWrite(rp); }).then(function (ai) { rpAiSave(rp, ai); if (typeof rxSave === "function") rxSave(rp, ai, x.why); R.reports.push({ id: x.id, t: rp.title, head: (ai.out && ai.out.headline) || "", view: rp.view && rp.view.stance, bad: (ai.numBad || []).slice(0, 6) }); R.rp = R.rp || []; R.rp.push({ rp: rp, ai: ai }); }); }).catch(function (e) { fails.push((x.t || x.id) + ": " + e.message); });
    }); }, Promise.resolve()).then(function () { if (!R.reports.length) throw new Error(fails.join(" / ") || "만들지 못했어요"); return { st: fails.length ? "warn" : "ok", msg: R.reports.map(function (r) { return r.t; }).join(" · ") + (fails.length ? " / 못 만듦 — " + fails.join(" / ") : "") }; });
  } },
  cards: { t: "카드 그리기", lim: 1200000, run: function (R) { return atCards(R); } },
  copy: { t: "업로드 글 다듬기 · 검수", lim: 3000000, ai: 1, run: function (R) { return atCopy(R); } },
  follow: { t: "실적 팔로업", lim: 3900000, ai: 1, run: function () {
    if (AT.cfg && AT.cfg.follow === false) return { st: "skip", msg: "설정에서 꺼 둠" };
    var fp = function (p) { return smDailyPost(Object.assign({ _op: "follow" }, p)); };
    return fp({ status: 1 }).then(function (S) {
      if (!S || !S.ok) throw new Error((S && (S.msg || S.reason)) || "상태를 읽지 못했어요"); var due = (S.due || []).filter(function (x) { return !x.tried; }); if (!due.length) return { st: "ok", msg: "오늘 새로 반영할 실적이 없어요" + (S.plan && S.plan[0] ? " · 다음 " + S.plan[0].s + " " + (S.plan[0].day || "") : "") };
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
  var S = hubSrc(x.ctx); return S ? Promise.resolve(S.prep()).then(function () { return hubFonts(S.build); }) : aiDeck(x.ctx).then(function (d) { return d.list; });   // v18.01 글꼴 준비 · 다시 그리기 · 깨진 글자 검사는 fontx.js가 맡는다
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
  R.decks = []; var fails = [], miss = [], size0 = hubSize(), up = 0, lost = 0; if (size0 !== "post") cardSizeApply("post");
  return L.reduce(function (p, x) { return p.then(function () { if (typeof FX !== "undefined") FX.last = "";
    return atLimit(atBuild(x, R), 150000, x.t).then(function (list) {
      if (!list || !list.length) throw new Error("데이터가 아직 없어요");
      var d = R.decks.length, D = { d: d, ctx: x.ctx, mk: x.mk, t: x.t, why: x.why || "", n: list.length, names: list.map(function (i) { return i.name; }), cap: atCap(x, list), txt: String(CARD_TXT || "").slice(0, 3500), up: 0 }; if (typeof FX !== "undefined") { D.fx = FX.ver; if (FX.last) { D.miss = FX.last.slice(0, 40); miss.push(x.t + "(" + D.miss + ")"); } } R.decks.push(D); AT.run.now = x.t;
      return list.reduce(function (q, it, i) { return q.then(function () { var b64 = atJpeg(it.cv); AT.img[[atDay(), R.slot, d, i].join(":")] = b64; return atPost({ img: { day: atDay(), slot: R.slot, d: d, i: i, b64: b64 } }).then(function (j) { if (j && j.ok) { D.up++; up++; } else lost++; }).catch(function () { lost++; }); }); }, Promise.resolve());
    }).catch(function (e) { fails.push(x.t + " — " + e.message); });
  }); }, Promise.resolve()).then(function () {
    if (size0 !== "post") cardSizeApply(size0); CARD_STYLE = "regular"; CARD_SERIES = ""; CARD_UNIT = ""; CARD_MKT = null; var n = R.decks.reduce(function (a, d) { return a + d.n; }, 0);
    if (!R.decks.length) throw new Error(fails.join(" / ") || "그리지 못했어요");
    return { st: fails.length || lost || miss.length ? "warn" : "ok", msg: R.decks.length + "묶음 " + n + "장" + (miss.length ? " · 글꼴에 없어 깨진 글자가 남은 묶음: " + miss.join(", ") : "") + (lost ? " · 서버에 못 올린 " + lost + "장(이 기기에서 다시 그릴 수 있어요)" : "") + (fails.length ? " / 못 만든 묶음: " + fails.join(" / ") : "") };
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
    var first = S.ai && o.noAi ? Promise.resolve({ st: "skip", msg: "Claude가 하는 일은 GitHub에서만 돌아 이번에는 건너뛰었어요" }) : S.ai && stopAi ? Promise.resolve({ st: "bad", msg: "앞 단계와 같은 이유로 건너뜀 — " + stopAi }) : go().catch(function (e) { if (k === "boot" || (S.ai && !atHopeless(e.message) && k !== "follow" && k !== "copy")) { row.retry = 1; return atWait(o.fast ? 50 : 20000).then(go); } throw e; });
    return first.catch(function (e) { if (S.ai && atHopeless(e.message)) stopAi = e.message; return { st: "bad", msg: e.message || "알 수 없는 이유" }; }).then(function (r) { row.st = r.st; row.msg = String(r.msg || "").slice(0, 700); row.ms = Date.now() - t0; atPaint(); if (r.st !== "bad" && /^(world|daily)$/.test(k) && typeof lvStamp === "function") lvStamp(k); return atSave(R).then(function () { if (k === "boot" && r.st === "bad") throw new Error("시세를 읽지 못해 멈춤"); }); });
  }); }, Promise.resolve()); }).catch(function (e) { R.stop = e.message; }).then(function () {
    R.done = true; R.end = Date.now(); if (typeof WD !== "undefined" && WD.d && WD.d.day === atDay()) R.head = WD.d.data.headline;
    return atPost({ get: 1 }).then(function (j) { if (j && j.ok) { if (j.sub) { AT.sub = j.sub; if (typeof SB !== "undefined") SB.st = j.sub; } AT.hist = j.hist; } }).catch(function () {}).then(function () { return atSave(R); });
  }).then(function (saved) { if (typeof lvStamp === "function") lvStamp("run"); window.alert = al0; try { smSetMk(mk0, true); } catch (e) {} var out = atSlim(R); out.saved = saved; AT.run = null; atPaint(); return out; });
}
function atLoad(force) {
  if (AT.loaded && !force) return Promise.resolve(true);
  return atPost({ get: 1 }).then(function (j) { if (!j || !j.ok) throw new Error((j && (j.msg || j.reason)) || "서버 응답 없음"); AT.today = j.today; AT.last = j.last || {}; AT.due = j.due || []; AT.kick = j.kick || null; AT.at = Date.now(); AT.hist = j.hist; AT.cfg = j.cfg; AT.sub = j.sub || null; if (j.sub && typeof SB !== "undefined") SB.st = j.sub; AT.loaded = true; AT.err = ""; atMarkDone(); atNudge(); return true; }).catch(function (e) { AT.err = e.message; return false; });
}
/* 앱을 열었는데 돌아야 할 작업이 안 돌았으면 서버에 시작 신호를 부탁한다(같은 작업을 40분 안에 두 번 켜지 않는 것은 서버가 막는다) */
function atNudge() {
  if (navigator.webdriver || AT.run || !AT.due.length || !AT.kick || !AT.kick.gh || Date.now() - (AT.nudge || 0) < 300000) return; AT.nudge = Date.now();
  atPost({ tick: 1 }).then(function (j) { if (j && j.ok && j.kick) { AT.kick = j.kick; atPaint(); } }).catch(function () {});
}
/* 도는 중이거나 막 켠 동안에는 45초마다 진행 상황을 다시 읽는다 */
function atLive() { var T = atRunsT(), K = (AT.kick && AT.kick.slots) || {}; return ["morning", "coin", "close"].some(function (s) { var r = T[s]; return r ? !r.done && !r.stop && Date.now() - (r.at || r.start) < 6000000 : K[s] && Date.now() - K[s] < 2400000; }); }
setInterval(function () { if (document.hidden || AT.run || !AT.loaded || !atLive() || typeof currentTab === "undefined" || !/^(auto|ops|channel|onecard)$/.test(currentTab)) return; if (typeof lvBusy === "function" && lvBusy()) return; atLoad(true).then(function () { if (currentTab === "ops" && typeof oxRender === "function") { var y = window.scrollY; oxRender(); window.scrollTo(0, y); } else atPaint(); }); }, 45000);
/* 로봇이 만든 묶음을 이 기기의 '오늘 만든 것'에도 표시 → 작업실 진행 상황이 맞게 보인다 */
function atMarkDone() { try { var have = {}; hubDoneLoad().forEach(function (x) { have[x.ctx] = 1; }); var T = atRunsT(); Object.keys(T).forEach(function (s) { (T[s].decks || []).forEach(function (d) { if (!have[d.ctx]) { have[d.ctx] = 1; hubDoneAdd(d.ctx, d.t); } }); }); } catch (e) {} }
/* 작업실 맨 위: 자동 작업이 끝났으면 결과로 바로 */
function atBanner() {
  var root = document.getElementById("oxRoot"); if (!root) return; var old = root.querySelector(".atBan"); if (old) old.remove();
  var T = atRunsT(), ks = ["morning", "coin", "close"].filter(function (s) { return T[s] && T[s].done; }), n = 0, bad = 0; ks.forEach(function (s) { n += (T[s].decks || []).length; bad += atSum(T[s]).bad.length + (T[s].stop ? 1 : 0); });
  var d = document.createElement("button"); d.type = "button"; d.className = "atBan" + (bad ? " bad" : ks.length ? " ok" : ""); d.innerHTML = '<span class="i">' + atIc(bad ? "bad" : ks.length ? "ok" : "skip") + '</span><span><b>' + (ks.length ? "자동 작업 " + ks.map(function (s) { return AT_SLOT[s].t; }).join(" · ") + " 끝남 — 카드 " + n + "묶음" + (bad ? ", 실패 " + bad + "단계" : "") : "오늘 자동 작업 기록이 아직 없어요") + '</b><small>결과와 업로드 글은 오늘 결과에서 확인하세요</small></span><em>오늘 결과 보기</em>'; d.onclick = function () { shGo("auto"); };
  root.insertBefore(d, root.firstChild);
}
/* ---------- 화면: 오늘 결과 ---------- */
var AT_NM = { ok: "됨", warn: "확인", bad: "실패", skip: "건너뜀", run: "하는 중" };
function atIc(k) { return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ({ ok: '<path d="M5.5 12.5l4.2 4.2 8.8-9.4"/>', warn: '<path d="M12 6.5v7M12 17.4h.01"/>', bad: '<path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/>', skip: '<path d="M7 12h10"/>', run: '<path d="M12 4.5a7.500 7.500 0 1 0 7.500 7.500"/>' }[k] || "") + '</svg>'; }
var AT_DUE = { morning: 420, coin: 540, close: 1080 };   // 07시대 · 09시대 · 18시대
function atNext(slot) {   // 아직 기록이 없는 작업의 상태 → { k, tx }
  var m = (Date.now() - Date.parse(atDay() + "T00:00:00+09:00")) / 60000, d = AT_DUE[slot], wd = new Date(atDay() + "T00:00:00Z").getUTCDay(), K = AT.kick || {}, at = (K.slots || {})[slot];
  if (slot === "close" && (wd === 0 || wd === 6)) return { k: "skip", tx: "주말에는 쉬어요" }; if (m < d) return { k: "skip", tx: "오늘 " + d / 60 + "시대에 시작해요" };
  if (at && Date.now() - at < 2400000) return { k: "run", tx: atHM(at) + "에 시작 신호를 보냈어요" }; if (atLive()) return { k: "skip", tx: "앞 작업이 끝나면 이어서 돌아요" }; if (m < d + 60 && K.gh !== false) return { k: "skip", tx: "곧 시작해요" };
  return { k: "bad", tx: "아직 시작되지 않았어요" };
}
function atNextTxt(slot) { return atNext(slot).tx; }
/* 자동 시작이 막혔을 때만 보이는 안내: 무엇이 빠졌고, 무엇을 하면 되는지 */
function atRepo() { return (AT.kick && AT.kick.repo) || (typeof SB !== "undefined" && SB.st && SB.st.info && SB.st.info.repo) || ""; }
function atKeyUrl() { var o = atRepo().split("/")[0]; return "https://github.com/settings/personal-access-tokens/new?name=StockMind&description=" + encodeURIComponent("StockMind 매일 자동 작업 시작") + (o ? "&target_name=" + encodeURIComponent(o) : "") + "&expires_in=366&actions=write"; }
function atKeySteps() {
  var a = function (u, t) { return '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>'; }, nm = atRepo().split("/")[1] || "이 저장소";
  return '<ol class="sbSteps"><li><b>GitHub에서 열쇠 만들기</b><p>' + a(atKeyUrl(), "만들기 화면 열기") + '를 누르면 이름, 기간, 권한이 채워져 있어요. <b>Repository access</b>에서 <b>Only select repositories</b>를 고르고 <b>' + atE(nm) + '</b>을 선택한 뒤 맨 아래 <b>Generate token</b>을 눌러 나온 값을 복사해요.</p></li>' +
    '<li><b>Vercel에 넣기</b><p>' + a("https://vercel.com/dashboard", "Vercel") + '에서 이 프로젝트의 Settings › Environment Variables에 아래 이름으로 넣고 저장해요. 채팅이나 이 화면에는 붙여 넣지 마세요.</p><span class="sbCode"><code>GH_TOKEN</code><button class="wdBtn" data-sbcp="GH_TOKEN">복사</button></span></li>' +
    '<li><b>다시 배포</b><p>Deployments에서 맨 위 배포의 ⋯ 메뉴 › Redeploy를 눌러요. 1~2분 뒤 이 화면을 새로 열면 빠진 작업이 바로 시작돼요.</p></li></ol>';
}
function atKickHtml() {
  var K = AT.kick, l = K && K.last, gone = K && !K.gh, stuck = K && K.gh && l && !l.ok && l.need !== "RETRY" && Date.now() - l.at < 36 * 3600e3; if (!K || (!gone && !stuck)) return "";
  var max = stuck && l.need === "MAX", url = atRepo() ? "https://github.com/" + atRepo() + "/actions/workflows/daily.yml" : "";
  return '<section class="atBox atKick"><h3>' + (gone ? "매일 제시간에 시작하려면 열쇠가 하나 필요해요" : max ? "오늘 작업이 끝까지 가지 못했어요" : "자동 시작이 막혔어요") + '</h3><p>' + (gone ? "지금은 GitHub 예약에 기대고 있는데, 이 예약이 몇 시간씩 늦거나 빠져요. 아래를 한 번만 해 두면 앱이 직접 시간 맞춰 시작해요." : atE(l.msg) + (l.need === "GH_TOKEN" ? ". 새 열쇠로 바꾸면 다시 시작돼요." : "")) + '</p>' + (gone || l.need === "GH_TOKEN" ? atKeySteps() : "") + (url ? '<p class="d">오늘 것을 바로 보려면 <a href="' + url + '" target="_blank" rel="noopener">GitHub의 매일 자동 작업</a>에서 Run workflow를 누르세요. 손으로 누른 실행은 늦지 않아요.</p>' : "") + '</section>';
}
function atSum(r) { var S = r.steps || []; return { ok: S.filter(function (x) { return x.st === "ok"; }).length, warn: S.filter(function (x) { return x.st === "warn"; }), bad: S.filter(function (x) { return x.st === "bad"; }) }; }
/* v18.00 오늘 결과 = 아침 신문 한 면. 결론 → 숫자 → 오늘 시장 → 확인할 것 → 올릴 카드 → 새로 쓴 글 → 기록 순서로 읽는다 */
var AT_BOARD = [["^KS11", "코스피"], ["^KQ11", "코스닥"], ["^GSPC", "S&P500"], ["^IXIC", "나스닥"], ["KRW=X", "달러/원"], ["GLD", "금"], ["USO", "원유"], ["BTC-USD", "비트코인"]];
function atMkt() { return AT_BOARD.map(function (x) { var S = typeof nbStat === "function" ? nbStat(x[0]) : null; return S && S.last != null ? { sym: x[0], n: x[1], v: S.last, r: S.ret1, d5: S.ret5, m1: S.m1 } : null; }).filter(Boolean); }
function atHead0(M) {   // 정리가 아직 없을 때 숫자로만 만든 한 문장
  var k = M.filter(function (x) { return x.sym === "^KS11"; })[0], u = M.filter(function (x) { return x.sym === "^GSPC"; })[0], w = function (x) { return x.n + (Math.abs(x.r) < 0.0005 ? "는 제자리" : (x.r > 0 ? " 오르고" : " 내리고")); }; if (!k || !u) return "오늘 시장을 읽어 오는 중이에요";
  var e = Math.abs(u.r) < 0.0005 ? "제자리였어요" : u.r > 0 ? "올랐어요" : "내렸어요"; return (k.r > 0) === (u.r > 0) ? "코스피와 S&P500이 함께 " + e : "코스피는 " + (k.r > 0 ? "오르고" : "내리고") + " S&P500은 " + e;
}
function atWhenTxt(T, run) {   // 한 줄 상태: 아침 07:52 끝남 · 코인 09:25 끝남 · 국내 마감 오늘 18시대에 시작
  var C = AT.cfg || {}; return '<ul class="atWhen">' + ["morning", "coin", "close"].map(function (s) { var r = run && run.slot === s ? run : T[s], k = "", tx = ""; if (!r) { var nx = C[s] === false || C.on === false ? { k: "skip", tx: "꺼 둠" } : AT.loaded ? atNext(s) : { k: "skip", tx: "확인하는 중" }; tx = nx.tx; k = nx.k; } else { var q = atSum(r), dead = !r.done && r !== run && Date.now() - (r.at || r.start) > 9000000; k = dead || q.bad.length || r.stop ? "bad" : !r.done ? "run" : "ok"; tx = dead ? "중간에 멈췄어요" : !r.done ? "하는 중 — " + atE((r.steps[r.steps.length - 1] || {}).t || "") : atHM(r.end) + " 끝남" + (q.bad.length ? ", 실패 " + q.bad.length : ""); } return '<li class="' + k + '"><i>' + atIc(k || "skip") + '</i><b>' + AT_SLOT[s].t + '</b><span>' + tx + '</span></li>'; }).join("") + '</ul>';
}
function atIssues(T, run) { var L = []; ["morning", "coin", "close"].forEach(function (s) { var r = T[s]; if (!r || (run && run.slot === s)) return; var q = atSum(r); q.bad.concat(q.warn).forEach(function (x) { L.push({ s: s, x: x }); }); if (r.stop) L.unshift({ s: s, x: { st: "bad", t: "실행 중단", msg: r.stop } }); }); return L; }
/* 오늘 새로 쓴 글: 리포트 · 종목 분석 · 본질·변수 · 구루 · 실적을 한 줄씩 */
function atNews(T) {
  var L = [], day = atDay(), kd = function (ms) { return ms ? new Date(ms + 9 * 3600e3).toISOString().slice(0, 10) : ""; };
  ["morning", "coin", "close"].forEach(function (s) { ((T[s] && T[s].reports) || []).forEach(function (r) { L.push({ k: "리포트", t: r.t, d: r.head || "", tag: r.view, act: "rep:" + r.id, bad: (r.bad || []).length ? "근거에 없는 숫자 " + r.bad.join(", ") : "" }); }); ((T[s] && T[s].an) || []).forEach(function (x) { L.push({ k: "종목 분석", t: x.t || x.name, d: x.why || "", act: "an:" + x.id }); }); });
  if (typeof CORE !== "undefined" && CORE.ans && CORE.ans.day === day) L.push({ k: "본질·변수", t: (CORE.ans.j.essence || {}).one || "이번 주 점검", d: CORE.ans.j.stance || "", tag: (CORE.ans.j.essence || {}).verdict, act: "go:core" });
  var S = typeof GXA !== "undefined" && GXA.doc && GXA.doc.sum; if (S && kd(S.at) === day) L.push({ k: "구루", t: S.head, d: "거장 종합 해석을 새로 썼어요", act: "go:guru" });
  if (typeof FU !== "undefined" && FU.data) (FU.list || []).forEach(function (y) { var d = FU.data[y]; if (d && kd(d.savedAt) === day) L.push({ k: "실적", t: fuNm(y) + " " + (d.quarter || ""), d: (d.verdict && d.verdict.label) || "", act: "fu:" + y }); });
  return L;
}
function atHtml() {
  var T = atRunsT(), run = AT.run, h = '<div class="nx">', order = ["morning", "coin", "close"], C = AT.cfg || {}, M = atMkt(), Wd = typeof WD !== "undefined" && WD.d && WD.d.data ? WD.d : null, Wx = Wd && Wd.day === atDay() ? Wd : null, W = Wx && Wx.data, Wo = !W && Wd ? Wd.data : null;
  h += nxHead({ t: nxDate(atDay()) + (Wx ? ", " + atHM(Wx.at) + " 정리" : ""), s: atE(W ? W.headline : atHead0(M)), d: W && W.mood ? "<b>" + atE(W.mood) + "</b> " + atE(W.moodWhy) : "", r: '<button class="nxB" data-at="cfg">설정</button><button class="nxB on" data-at="run"' + (run ? " disabled" : "") + '>' + (run ? "실행하는 중" : "지금 실행") + '</button>' });
  if (window.SM_MISS && SM_MISS.length) h += '<div class="wdErr"><b>저장소에 올라가지 않은 파일이 있어요</b> ' + atE(SM_MISS.join(", ")) + ' — 이 파일을 GitHub에 올려야 정리와 카드가 만들어져요</div>';
  if (AT.err) h += '<div class="wdErr"><b>기록을 불러오지 못했어요</b> ' + atE(AT.err) + '</div>';
  if (AT.open === "cfg") h += atCfgHtml(C);
  if (AT.open === "run" && !run) { var gh = !!(AT.kick && AT.kick.gh), url = atRepo() ? "https://github.com/" + atRepo() + "/actions/workflows/daily.yml" : ""; h += '<section class="atBox atPick"><h3>무엇을 지금 돌릴까요?</h3>' + (gh ? '<div>' + order.map(function (s) { return '<button data-at="go:' + s + '"><b>' + AT_SLOT[s].t + '</b><span>' + AT_SLOT[s].d + '</span></button>'; }).join("") + '</div><label><input type="checkbox" data-atforce> 오늘 이미 만든 정리와 브리핑도 새로 만들기 (구독 사용량을 한 번 더 써요)</label><p>GitHub에서 돌아가므로 화면을 꺼도 돼요. 아침 작업은 1시간쯤 걸려요.</p>' : '<p class="big">' + (url ? '<a href="' + url + '" target="_blank" rel="noopener">GitHub의 매일 자동 작업</a>을 열고 <b>Run workflow</b>에서 morning, coin, close 가운데 하나를 골라 눌러 주세요. 늦지 않고 바로 시작해요.' : "GitHub 저장소의 Actions › 매일 자동 작업 › Run workflow를 눌러 주세요.") + '</p>') +
    '<details><summary>이 화면에서 돌리기</summary><p>' + (gh ? "GitHub가 막혔을 때만 쓰세요. 끝날 때까지 이 화면을 켜 두어야 해요." : "숫자와 카드만 새로 만들어요. Claude가 쓰는 글은 GitHub에서만 만들 수 있어 빠져요. 끝날 때까지 이 화면을 켜 두어야 해요.") + '</p><p>' + order.map(function (s) { return '<button class="nxB sm" data-at="here:' + s + '">' + AT_SLOT[s].t + '</button> '; }).join("") + '</p></details></section>'; }
  var setup = typeof sbState === "function" && SB.st && sbState(SB.st).setup; if (setup) h += sbCardHtml();
  h += atWhenTxt(T, run) + atKickHtml();
  if (run) h += '<section class="atBox"><h3>지금 하는 일</h3><ol class="atSteps">' + run.steps.map(atStepHtml).join("") + '</ol></section>';
  if (M.length) h += nxStats(M.map(function (x) { return { l: x.n, v: cPrice(x.sym, x.v), s: nxP(x.r), c: nxCls(x.r), sp: nxPx(x.sym, 90).map(function (p) { return p[1]; }) }; }), { cls: "bd" });
  /* 오늘 시장 */
  var bars = M.slice().sort(function (a, b) { return b.r - a.r; }).map(function (x) { return { n: x.n, v: x.r, s: "5일 " + nxP(x.d5) + " · 1개월 " + nxP(x.m1) }; });
  h += '<div class="nxSheet" style="border-top:0;border-radius:0 0 6px 6px">';
  if (M.length) h += '<div class="nx2 nxSec"><div>' + (W || Wo ? '<div class="nxSh"><h2>' + (W ? "오늘 시장" : "시장 정리") + '</h2>' + (W ? "" : "<p>" + atKo(Wd.day) + " " + atHM(Wd.at) + "에 쓴 글</p>") + '<div class="r"><button class="nxLink" data-at="world">세계 소식까지 읽기</button></div></div>' + (W ? "" : '<p class="atOld">오늘 정리는 아직이에요. 나올 때까지 지난 글을 보여 드려요. 글 속 숫자는 그날 기준이고, 위의 숫자가 최신이에요.</p>') + '<ul class="atMkt">' + (W || Wo).market.map(function (x) { return '<li><b>' + atE(x.k) + '</b><div><p>' + atE(x.line) + '</p>' + (x.why ? '<small>' + atE(x.why) + '</small>' : "") + '</div></li>'; }).join("") + '</ul>' + ((W || Wo).world && (W || Wo).world.length ? '<div class="nxSh atWd"><h2>세계에서 온 소식</h2></div><ul class="atMkt">' + (W || Wo).world.slice(0, 3).map(function (x) { return '<li><b>' + atE(x.area) + '</b><div><p>' + atE(x.title) + '</p><small>' + atE(x.why || x.what) + '</small></div></li>'; }).join("") + '</ul>' : "") + ((W || Wo).calm ? '<p class="nxQuote atCalm">' + atE((W || Wo).calm) + '</p>' : "") : '<div class="nxSh"><h2>오늘 시장</h2></div><div class="nxEmpty"><b>오늘 정리는 아직이에요</b>' + (AT.loaded ? "아침 작업이 끝나면 여기에 올라와요. 숫자는 지금 그대로 최신이에요." : "불러오는 중이에요.") + '</div>') + '</div><div>' + nxFig({ type: "bar", div: 1, rows: bars, fmt: nxP, rh: 32, t: "하루 등락", d: "마지막 종가 기준, 전일 대비", src: "야후 파이낸스 일봉" }) + nxFig({ type: "line", h: 210, y0: 0, fmt: function (v) { return nxP(v, 0); }, series: [["^KS11", "코스피", "#14161c"], ["^GSPC", "S&P500", "#b8892f"], ["BTC-USD", "비트코인", "#0f8f8a"]].map(function (x) { return { n: x[1], c: x[2], p: nxRe(nxPx(x[0], 92)) }; }), t: "석 달 동안 얼마나 움직였나", d: "석 달 전을 0%로 맞춤", src: "야후 파이낸스 일봉", cls: "gap" }) + '</div></div>';
  /* 확인할 것 */
  var iss = atIssues(T, run), badN = iss.filter(function (o) { return o.x.st === "bad"; }).length, anyRun = order.some(function (s) { return T[s]; });
  if (anyRun && iss.length) h += '<details class="nxSec atChk"' + (badN || AT.chkOpen ? " open" : "") + '><summary><h2>' + (badN ? "실패 " + badN + "건" : "확인할 것 " + iss.length + "건") + '</h2><p>' + (badN ? "나머지는 정상으로 끝났고, 실패한 칸은 지난 값을 그대로 보여 줘요" : "결과는 모두 나왔어요. 올리기 전에 한 번 읽어 볼 메모예요") + '</p></summary><ul class="atIss">' + iss.map(function (o) { return '<li class="' + o.x.st + '"><span class="i">' + atIc(o.x.st) + '</span><div><b>' + atE(o.x.t) + '</b><small>' + AT_SLOT[o.s].t + '</small><p>' + atE(o.x.msg) + '</p></div>' + (o.x.k ? '<button class="nxB sm" data-at="re:' + o.s + ":" + o.x.k + '"' + (run ? " disabled" : "") + '>다시</button>' : "") + '</li>'; }).join("") + '</ul></details>';
  else if (anyRun) h += '<div class="nxSec atOkay">' + atIc("ok") + ' 모두 정상으로 끝났어요. 카드만 골라서 올리면 됩니다.</div>';
  h += '</div>';
  /* 카드 */
  var D = [], Do = []; order.slice().reverse().concat(["manual"]).forEach(function (s) { var S = atShown(s); (S.r && S.r.decks || []).forEach(function (d) { (S.old ? Do : D).push({ s: s, d: d, old: S.old ? S.day : "" }); }); });
  var post = oxPostLoad(), up = D.filter(function (x) { return post[x.s + "/" + x.d.ctx]; }).length, deckHtml = function (L) { return '<div class="atDecks">' + L.map(function (x) { var d = x.d, id = x.s + ":" + d.d, bad = (d.chk && d.chk.length || 0) + ((d.cap && d.cap.odd || []).length ? 1 : 0), pk = x.s + "/" + d.ctx, on = !x.old && post[pk];
    return '<article class="atDeck' + (on ? " done" : "") + '"><button class="cv" data-at="deck:' + id + '" aria-label="' + atE(d.t) + ' 열기"><img alt="" data-atimg="' + id + ':0"></button><div class="b"><b>' + atE(d.t) + '</b><small>' + (x.old ? atKo(x.old) + " " : "") + AT_SLOT[x.s].t + ", " + d.n + '장' + (bad ? ' <em>확인 ' + bad + '</em>' : "") + '</small>' + (x.old ? "" : '<label><input type="checkbox" data-atpost="' + atE(pk) + '"' + (on ? " checked" : "") + '> 올림</label>') + '</div></article>'; }).join("") + '</div>'; };
  h += '<div class="nxSheet">' + nxSec("올릴 카드", D.length ? D.length + "묶음 " + D.reduce(function (a, x) { return a + x.d.n; }, 0) + "장. 누르면 카드 전체와 업로드 글이 열려요" : "", D.length ? deckHtml(D) : '<div class="nxEmpty"><b>오늘 카드는 아직이에요</b>' + (anyRun ? "위 ‘확인할 것’에 이유가 있어요." : Do.length ? "나올 때까지 아래에 마지막 카드를 보여 드려요." : "정해진 시각에 자동으로 시작해요.") + '</div>', { r: D.length ? '<span class="atUp">올림 ' + up + " / " + D.length + '</span>' : "" });
  if (Do.length) h += nxSec("지난 카드", "오늘 것이 나오면 자동으로 바뀌어요. 그림은 며칠 뒤 지워져요", deckHtml(Do));
  /* 새로 쓴 글 */
  var N = atNews(T), Lm = AT.last && AT.last.morning, No = !N.length && Lm ? atNews({ morning: Lm.run }) : []; if (N.length || No.length) h += nxSec(N.length ? "오늘 새로 쓴 글" : "최근에 쓴 글", N.length ? "리포트와 분석은 전문을 바로 읽을 수 있어요" : atKo(Lm.day) + "에 쓴 글이에요. 전문을 바로 읽을 수 있어요", '<ul class="nxList">' + (N.length ? N : No).map(function (x) { return '<li><b><span class="atK">' + x.k + '</span>' + atE(x.t) + '</b>' + (x.d || x.bad ? '<p>' + atE(x.d) + (x.bad ? ' <span class="wn">' + atE(x.bad) + '</span>' : "") + '</p>' : "") + '<div class="r">' + (x.tag ? nxTag(atE(x.tag)) : "") + '<button class="nxB sm" data-at="' + atE(x.act) + '">읽기</button></div></li>'; }).join("") + '</ul>');
  h += '</div>';
  h += (setup ? "" : '<div class="wdGrid">' + (typeof sbCardHtml === "function" ? sbCardHtml() : "") + atHistHtml() + '</div>');
  if (anyRun) h += '<details class="atBox atAll"><summary>단계별 기록 전부 보기</summary>' + order.filter(function (s) { return T[s]; }).map(function (s) { return '<h4>' + AT_SLOT[s].t + ' <small>' + atHM(T[s].start) + "~" + (T[s].end ? atHM(T[s].end) : "") + (T[s].by === "robot" ? " · 자동" : " · 직접") + '</small></h4><ol class="atSteps">' + (T[s].steps || []).map(atStepHtml).join("") + '</ol>'; }).join("") + '</details>';
  return h + '</div>';
}
function atStepHtml(x) { return '<li class="' + x.st + '"><span class="i">' + atIc(x.st) + '</span><div><b>' + atE(x.t) + '</b><em>' + AT_NM[x.st] + (x.ms > 1500 ? " · " + (x.ms > 90000 ? Math.round(x.ms / 60000) + "분" : Math.round(x.ms / 1000) + "초") : "") + '</em>' + (x.msg ? '<p>' + atE(x.msg) + '</p>' : "") + '</div></li>'; }
var AT_TASK = { world: "시장·세계 정리", core: "본질·변수", cal: "경제 일정", retro: "회고", daily: "오늘 브리핑", report: "리포트 글", copy: "업로드 글", check: "검수", analyst: "애널리스트 분석", inspect: "분석 재검토", why: "이슈 이유", anomaly: "데이터 원인", guruN: "구루 발언", guruA: "구루 해석", guruS: "구루 요약", brief: "해설", review: "직접 검토" };
function atHistHtml() {
  var H = (AT.hist || []).filter(function (d) { return d.runs && d.runs.length; }); if (!H.length) return "";
  return '<section class="atBox"><h3>지난 7일</h3><ul class="atHist">' + H.map(function (d) { return '<li><b>' + atMD(d.day) + '</b><div>' + ["morning", "coin", "close"].map(function (s) { var r = d.runs.filter(function (x) { return x.slot === s; })[0]; if (!r) return ""; var c = !r.done ? "bad" : r.bad.length ? "bad" : r.warn ? "warn" : "ok"; return '<span class="' + c + '" title="' + atE(r.bad.join(", ")) + '">' + atIc(c) + AT_SLOT[s].t + (r.bad.length ? " 실패 " + r.bad.length : "") + '</span>'; }).join("") + '</div><small>카드 ' + d.runs.reduce(function (a, r) { return a + r.decks; }, 0) + '묶음</small></li>'; }).join("") + '</ul></section>';
}
function atCfgHtml(C) {
  var sw = function (k, t, d) { return '<label class="sw"><input type="checkbox" data-atc="' + k + '"' + (C[k] !== false ? " checked" : "") + '><span><b>' + t + '</b><small>' + d + '</small></span></label>'; }, nm = function (k, t, d, u) { return '<label class="nm"><span><b>' + t + '</b><small>' + d + '</small></span><span><input type="number" min="0" data-atc="' + k + '" value="' + atE(C[k]) + '"> ' + u + '</span></label>'; };
  return '<section class="atBox atCfg"><h3>자동 작업 설정</h3><h4>언제</h4><div class="g">' + sw("on", "매일 자동 실행", "끄면 정해진 시각에 아무 일도 하지 않아요") + sw("morning", "아침 07시대", AT_SLOT.morning.d) + sw("coin", "코인 09시대", AT_SLOT.coin.d) + sw("close", "국내 마감 18시대", AT_SLOT.close.d + " (평일)") +
    '</div><h4>무엇을</h4><div class="g">' + sw("world", "시장 · 세계 정리", "아침과 국내 마감 뒤, 하루 두 번") + sw("daily", "오늘 브리핑 · 편성", "해설, 이슈 이유, 카드 고르기") + sw("deep", "순위 · 분석 · 본질 · 일정", "순위와 스캔은 매일, 본질·변수와 경제 일정은 매주, 회고는 일요일") + sw("guru", "구루", "새 13F 해석, 오래된 발언 다시 조사, 종합") + sw("follow", "실적 팔로업", "새 실적이 나온 종목과 자료가 빈 종목 (사용량을 가장 많이 써요)") +
    '</div><h4>하루에 얼마나</h4><div class="g">' + nm("report", "리포트", "아침에 쓸 개수", "건") + nm("an", "종목 분석", "네 가지 틀로 끝까지", "건") + nm("copy", "업로드 글 다듬기", "위에서부터", "묶음") + nm("followN", "실적", "하루에 받을 종목", "종목") + nm("guruN", "구루", "하루에 새로 읽을 사람", "명") + nm("weekMax", "주간 사용량 멈춤선", "구독 주간 사용량이 여기에 닿으면 쉬어요. 나머지는 내가 쓸 몫", "%") +
    '<label class="nm"><span><b>모델</b><small>Opus가 가장 정확하고 사용량도 가장 많이 써요</small></span><span><select data-atc="model">' + [["opus56", "모두 Opus 5.6"], ["mix", "섞어 쓰기"], ["save", "아껴 쓰기"]].map(function (x) { return '<option value="' + x[0] + '"' + ((C.model || "opus56") === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + '</select></span></label></div><div class="a"><button class="nxB on" data-at="cfgsave">저장</button><button class="nxB" data-at="cfg">닫기</button></div></section>';
}
function atImg(k) {   // k = slot:d:i → dataURL (메모리 → 서버)
  var day = atShown(k.split(":")[0]).day, key = day + ":" + k; if (AT.img[key]) return Promise.resolve("data:image/jpeg;base64," + AT.img[key]); var p = k.split(":");
  return atPost({ imgget: { day: day, slot: p[0], d: +p[1], i: +p[2] } }).then(function (j) { if (!j || !j.ok) return null; AT.img[key] = j.b64; return "data:image/jpeg;base64," + j.b64; }).catch(function () { return null; });
}
function atFind(id) { var p = id.split(":"), r = atShown(p[0]).r; return r ? (r.decks || [])[+p[1]] : null; }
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
  if (!AT.loaded && !AT.loading) { AT.loading = true; Promise.all([atLoad(), nxWarm(), typeof coreLoadAns === "function" ? coreLoadAns() : null, typeof gxAiLoad === "function" ? gxAiLoad() : null, typeof fuSync === "function" ? (fuLoad(), fuSync()) : null, typeof wdLatest === "function" ? wdLatest() : null]).then(function () { AT.loading = false; if (currentTab === "auto") renderAuto(); }); }
  var ck = box.querySelector(".atChk"); if (ck) AT.chkOpen = ck.open; box.innerHTML = atHtml(); nxDraw(box); atImgs(box); if (typeof sbBind === "function") sbBind(box);
  box.onclick = function (e) { var b = e.target.closest ? e.target.closest("[data-at]") : null; if (b && box.contains(b) && !b.disabled) atAct(b.getAttribute("data-at"), b, box); };
  Array.prototype.forEach.call(box.querySelectorAll("[data-atpost]"), function (c) { c.onchange = function () { oxPostSet(c.getAttribute("data-atpost"), c.checked); c.closest(".atDeck").classList.toggle("done", c.checked); }; });
}
function atAct(a, b, box) {
  if (a === "cfg" || a === "run") { AT.open = AT.open === a ? "" : a; return renderAuto(); }
  if (/^go:(core|guru)$/.test(a)) return shGo(a.slice(3));
  if (a.indexOf("go:") === 0 || a.indexOf("here:") === 0) {
    var f = box.querySelector("[data-atforce]"), fo = !!(f && f.checked), sl = a.split(":")[1], gh = !!(AT.kick && AT.kick.gh); if (a.indexOf("here:") === 0) { AT.open = ""; atRun(sl, { force: fo, noAi: !gh }); return; }
    b.disabled = true; atPost({ kick: { slot: sl, force: fo || !!(atRunsT()[sl] && atRunsT()[sl].done) } }).then(function (j) { if (j && j.kick) AT.kick = j.kick; if (!j || !j.ok) throw new Error((j && (j.msg || j.reason)) || "서버 응답 없음"); AT.open = ""; smToast("시작 신호를 보냈어요. 1~2분 뒤부터 진행 상황이 보이고, 화면을 꺼도 계속돼요"); renderAuto(); }).catch(function (e) { b.disabled = false; smToast("시작하지 못했어요 — " + e.message, "bad"); renderAuto(); }); return;
  }
  if (a.indexOf("re:") === 0) { var p = a.split(":"), old = AT.today && AT.today.runs[p[1]]; atRedo(p[1], p[2], old); return; }
  if (a === "world") return shGo("world");
  if (a.indexOf("an:") === 0) { AN.ansId = a.slice(3); AN.view = "note"; return shGo("analyst"); } if (a.indexOf("fu:") === 0) return typeof fuOpen === "function" ? fuOpen(a.slice(3)) : shGo("follow");
  if (a.indexOf("deck:") === 0) return atOpenDeck(a.slice(5));
  if (a.indexOf("rep:") === 0) { if (typeof RP !== "undefined") { RP.want = a.slice(4); RP.view = "today"; } return shGo("report"); }
  if (a === "cfgsave") { var c = {}; Array.prototype.forEach.call(box.querySelectorAll("[data-atc]"), function (i) { c[i.getAttribute("data-atc")] = i.type === "checkbox" ? i.checked : i.tagName === "SELECT" ? i.value : +i.value; }); b.disabled = true; atPost({ cfg: c }).then(function (j) { if (!j || !j.ok) throw new Error((j && j.reason) || "응답 없음"); AT.cfg = j.cfg; if (AT.sub) { AT.sub.model = j.cfg.model; AT.sub.weekMax = j.cfg.weekMax; } AT.open = ""; smToast("설정을 저장했어요"); renderAuto(); }).catch(function (e) { b.disabled = false; smToast("저장하지 못했어요 — " + e.message, "bad"); }); }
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
    ".atWhen{display:flex;flex-wrap:wrap;gap:6px 26px;padding:0 0 14px!important;font-size:14px;color:var(--txt2)}.atWhen li{display:flex;align-items:center;gap:7px}.atWhen i{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#e5e8ec;color:#7a8494}.atWhen i svg{width:13px;height:13px}.atWhen .ok i{background:var(--good);color:#fff}.atWhen .warn i{background:var(--good);color:#fff}.atWhen .bad i{background:var(--bad);color:#fff}.atWhen .run i{background:var(--run);color:#fff}.atWhen .run svg{animation:atSpin 1.1s linear infinite}.atWhen b{font-weight:700;color:var(--txt)}.atWhen .bad span{color:var(--bad);font-weight:650}@keyframes atSpin{to{transform:rotate(360deg)}}.run>.i svg{animation:atSpin 1.1s linear infinite}@media(prefers-reduced-motion:reduce){.run>.i svg,.atWhen .run svg{animation:none}}",
    ".atBox .i,.atSteps .i,.atIss .i{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--card2);color:var(--muted)}.ok>.i{background:var(--goodSoft);color:var(--good)}.warn>.i{background:var(--warnSoft);color:var(--warn)}.bad>.i{background:var(--badSoft);color:var(--bad)}.run>.i{background:var(--runSoft);color:var(--run)}",
    ".nxStats.bd{border-left:1px solid var(--line);border-right:1px solid var(--line);grid-template-columns:repeat(8,minmax(0,1fr))}@media(max-width:1180px){.nxStats.bd{grid-template-columns:repeat(4,minmax(0,1fr))}.nxStats.bd>div:nth-child(n+5){border-top:1px solid var(--line2)}}@media(max-width:700px){.nxStats.bd{grid-template-columns:repeat(2,minmax(0,1fr))}.nxStats.bd>div:nth-child(n+3){border-top:1px solid var(--line2)}}",
    ".atMkt li{display:grid;grid-template-columns:92px minmax(0,1fr);gap:4px 14px;padding:13px 0;border-top:1px solid var(--line2)}.atMkt li:first-child{border-top:2px solid var(--ink)}.atMkt li>b{font-size:14px;font-weight:700;color:var(--goldInk);padding-top:2px}.atMkt p{font-size:16px;font-weight:650;line-height:1.55}.atMkt small{display:block;font-size:14px;color:var(--txt2);line-height:1.6;margin-top:2px}.atWd{margin-top:26px}.atCalm{border-top:1px solid var(--line);padding-top:16px!important;font-size:18px}.nxFig.gap{margin-top:26px!important}",
    ".atChk>summary{display:flex;align-items:baseline;gap:12px;cursor:pointer;list-style:none;flex-wrap:wrap}.atChk>summary::-webkit-details-marker{display:none}.atChk>summary h2{font-size:18px;font-weight:800;letter-spacing:-.02em}.atChk>summary h2::after{content:'';display:inline-block;width:8px;height:8px;border-right:2px solid var(--sub);border-bottom:2px solid var(--sub);transform:rotate(45deg);margin:0 0 4px 10px}.atChk[open]>summary h2::after{transform:rotate(-135deg);margin-bottom:-1px}.atChk>summary p{font-size:13.5px;color:var(--sub)}.atChk .atIss{margin-top:12px!important}.nxSec.atOkay{display:flex;align-items:center;gap:8px;color:var(--good);font-size:15px;font-weight:650}",
    ".atKick{border-left:4px solid var(--gold)}.atKick>p{margin:0 0 14px;font-size:15px;line-height:1.6;color:var(--txt2)}.atKick .sbSteps{margin-top:4px}.atKick .d{margin:4px 0 0;font-size:14px}.atKick a,.atPick a{color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px}.atPick .big{font-size:15px;line-height:1.65;color:var(--txt2);margin:0}.atPick details{margin-top:14px;border-top:1px solid var(--line2);padding-top:12px}.atPick summary{cursor:pointer;font-size:14px;font-weight:650;color:var(--txt2)}.atOld{margin:0 0 12px!important;font-size:14px;color:var(--sub);line-height:1.6}",
    ".atUp{font-size:14px;font-weight:700;color:var(--txt2);font-variant-numeric:tabular-nums}.atK{display:inline-block;min-width:76px;font-size:13.5px;font-weight:700;color:var(--goldInk)}.atCfg h4{margin:18px 0 2px;font-size:14px;color:var(--sub);font-weight:700}",
    ".atBox{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);padding:20px 22px;margin-bottom:16px;min-width:0}.atBox h3{margin:0 0 12px;font-size:18px;font-weight:800;letter-spacing:-.3px}.atBox h3 small{margin-left:8px;font-size:13.5px;font-weight:500;color:var(--sub)}.atBox h3 em{font-style:normal;color:var(--bad);margin-left:4px}.atOkay{display:flex;align-items:center;gap:8px;margin:0;color:var(--good);font-size:15px;font-weight:600}",
    ".atIss,.atSteps,.atHist{list-style:none;margin:0;padding:0}.atIss li,.atSteps li{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid var(--line2)}.atIss li:first-child,.atSteps li:first-child{border-top:0;padding-top:2px}.atIss li>div,.atSteps li>div{flex:1;min-width:0}.atIss b,.atSteps b{font-size:15.5px}.atIss small{margin-left:8px;color:var(--sub);font-size:13px}.atIss p,.atSteps p{margin:3px 0 0;font-size:14px;line-height:1.55;color:var(--txt2);overflow-wrap:anywhere}.atSteps em{font-style:normal;margin-left:9px;font-size:13px;color:var(--sub)}.atHead .wdBtn{background:transparent;border-color:#4a515d;color:#fff}",
    ".atDecks{display:grid;grid-template-columns:repeat(auto-fill,minmax(172px,1fr));gap:22px 16px}.atDeck{min-width:0}.atDeck .cv{display:block;width:100%;aspect-ratio:4/5;padding:0;border:1px solid var(--line);border-radius:4px;overflow:hidden;background:var(--card2);cursor:pointer}.atDeck .cv img{width:100%;height:100%;object-fit:cover;display:block}.atDeck .cv:hover{border-color:var(--muted)}.atDeck .b{padding:9px 2px 0}.atDeck small{display:block;font-size:12.5px;color:var(--sub)}.atDeck b{display:block;font-size:15px;line-height:1.4;margin-top:2px;word-break:keep-all}.atDeck small em{font-style:normal;color:var(--warn);font-weight:700}.atDeck label{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;color:var(--txt2);min-height:34px;cursor:pointer}.atDeck.done .cv{opacity:.45}.atNo{display:grid;place-items:center;height:100%;min-height:120px;font-size:13px;color:var(--sub);padding:10px;text-align:center}",
    ".atHist li{display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line2);font-size:14px}.atHist li:first-child{border-top:0}.atHist div{display:flex;flex-wrap:wrap;gap:4px 14px}.atHist span{display:inline-flex;align-items:center;gap:4px;color:var(--good)}.atHist span.warn{color:var(--warn)}.atHist span.bad{color:var(--bad)}.atHist small{color:var(--sub);font-size:13px;white-space:nowrap}",
    ".atPick>div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.atPick button{font:inherit;text-align:left;border:1px solid var(--line);background:var(--soft);color:var(--txt);border-radius:10px;padding:14px;cursor:pointer}.atPick button:hover{border-color:var(--ink)}.atPick button b{display:block;font-size:16px}.atPick button span{display:block;font-size:13px;color:var(--sub);margin-top:3px;line-height:1.45}.atPick label{display:flex;gap:8px;align-items:center;margin-top:12px;font-size:14px}.atPick p{margin:8px 0 0;font-size:13px;color:var(--sub)}",
    ".atCfg .g{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:4px 26px}.atCfg label{display:flex;gap:11px;align-items:flex-start;padding:11px 0;border-top:1px solid var(--line2);cursor:pointer}.atCfg label b{display:block;font-size:15px}.atCfg label small{display:block;font-size:13px;color:var(--sub);line-height:1.45;margin-top:1px}.atCfg .nm{justify-content:space-between;align-items:center}.atCfg .nm input{width:78px;font:inherit;font-size:15px;text-align:right;min-height:38px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--txt);padding:4px 8px}.atCfg .nm>span:last-child{white-space:nowrap;flex:none}.atCfg .nm small{font-weight:400}.atCfg .nm select{font:inherit;font-size:14.5px;min-height:38px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--txt);padding:4px 8px}.atCfg input[type=checkbox]{width:19px;height:19px;margin-top:2px;flex:none;accent-color:#14161c}[data-theme=dark] .atCfg input[type=checkbox]{accent-color:#efb93c}.atCfg .a{display:flex;gap:8px;margin-top:14px}",
    ".atAll summary{cursor:pointer;font-size:15px;font-weight:700}.atAll h4{margin:18px 0 8px;font-size:15.5px}.atAll h4 small{font-weight:500;color:var(--sub);margin-left:6px}.atM .y{margin:0 0 12px;color:var(--sub);font-size:14px;line-height:1.55}.atM .k{color:var(--good);font-size:14px;margin:12px 0}.atM .acts{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}.atM .strip{display:flex;gap:10px;overflow-x:auto;padding:4px 0 12px;scroll-snap-type:x proximity}.atM figure{margin:0;flex:0 0 min(300px,74vw);scroll-snap-align:start}.atM figure img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:10px;border:1px solid var(--line);background:var(--card2);display:block}.atM figcaption{font-size:13px;color:var(--sub);text-align:center;padding-top:4px}.atM .tx{margin-top:14px}.atM .tx header{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.atM .tx textarea{width:100%;box-sizing:border-box;font:inherit;font-size:14.5px;line-height:1.6;border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--soft);color:var(--txt);resize:vertical}.atM .wdErr ul{margin:6px 0 0;padding-left:18px}",
    "@media(max-width:800px){.atPick>div{grid-template-columns:minmax(0,1fr)}}@media(max-width:560px){.atBan em{display:none}.atBox{padding:16px 15px}.atDecks{grid-template-columns:repeat(2,minmax(0,1fr))}.atIss li{flex-wrap:wrap}.atHist li{grid-template-columns:44px minmax(0,1fr)}.atHist small{grid-column:2}}"
  ].join("\n"); document.head.appendChild(st);
})();
