/* ============================================================ v18.00 심화 자동 작업 + 늘 최신으로 (운영자 전용 단계 + 모두에게 쓰는 새로 고침)
   ① 예전에 사람이 눌러야만 새로워지던 일을 아침 자동 작업에 넣는다
      순위 · 전 종목 스캔(매일) / 본질 · 변수 Claude 점검(매주, 켜진 변수가 바뀌면 바로) / 종목 분석(하루 1건) · 매크로 분석(일요일)
      경제 일정(매주) / 데이터 이상 원인(걸린 날만) / 분석 회고 · 과거 데이터 점검(일요일) / 구루 발언 · 해석 · 종합 / 실적(새로 나온 것 · 비어 있는 것)
   ② 화면을 켜 두었거나 다시 돌아왔을 때, 서버에 새 자료가 있으면 알아서 바꿔 끼운다(새로 고침 필요 없음)
   결과는 모두 서버(op=kv · 보관함)에 두어 어느 기기에서 열어도 같다. 실패는 이유와 함께 '오늘 결과'에 남고 지난 값은 그대로 보인다.
   ============================================================ */
var DP = { why: "", anom: null, audit: null, calAt: 0 };
function dpDow() { return new Date(Date.now() + 9 * 3600e3).getUTCDay(); }
function dpAge(at) { return at ? (Date.now() - at) / 86400e3 : 1e9; }
function dpKv(k) { return typeof smKvGet === "function" ? smKvGet(k) : Promise.resolve(null); }
function dpPut(k, v, d) { return typeof smKvPut === "function" ? smKvPut(k, v, (d || 90) * 86400) : Promise.resolve(false); }
function dpTok() { try { return (typeof OWNER !== "undefined" && OWNER.token) || localStorage.getItem("sm.owner") || ""; } catch (e) { return ""; } }

/* ---------- 늦은 데이터 스스로 다시 받기 ---------- */
function dpRepair(Ms) {   // Ms = dhMarket 결과 → 무엇을 다시 받을지 정해 한 번만 부탁한다
  var snap = Ms.some(function (M) { return M.late || M.coinLate || (M.stale || []).length > 5; }), uni = Ms.filter(function (M) { return M.mk !== "coin" && M.off && !M.late; }).map(function (M) { return M.mk; });
  var L = []; if (snap) L.push("/api/cron-snapshot?run=1&universe=0&disc=0"); uni.forEach(function (m) { L.push("/api/cron-snapshot?universe=" + m + "&only=1"); }); if (!L.length) return Promise.resolve(false);
  return L.reduce(function (p, u) { return p.then(function () { return fetch(u, { headers: { "x-owner": dpTok() }, cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return null; }); }); }, Promise.resolve()).then(function () { return lvReload(); }).then(function () { return true; });
}

/* ---------- 단계 ---------- */
(function () {
  if (typeof AT_STEP === "undefined") return;
  var off = function () { return AT.cfg && AT.cfg.deep === false ? { st: "skip", msg: "설정에서 꺼 둠" } : null; };

  /* 데이터가 늦으면 스스로 다시 받아 보고, 그래도 늦으면 그때 '확인'으로 남긴다 */
  var data0 = AT_STEP.data.run; AT_STEP.data.lim = 900000; AT_STEP.data.t = "데이터 최신 확인 · 늦으면 다시 받기";
  AT_STEP.data.run = function (R) {
    var r0 = data0(R); if (r0.st === "ok" || R.fixed || R.krOff) return r0; R.fixed = 1;
    var want = R.slot === "coin" ? ["coin"] : R.slot === "close" ? ["kr"] : ["kr", "us", "coin"];
    return dpRepair((OPS.Ms || []).filter(function (M) { return want.indexOf(M.mk) >= 0; })).then(function (did) { if (!did) return r0; opsCompute(); var r1 = data0(R); r1.msg = "늦은 자료를 다시 받음 · " + r1.msg; return r1; });
  };

  AT_STEP.scan = { t: "종목 순위 · 전 종목 스캔", lim: 1500000, run: function () {
    var o = off(); if (o) return o; var n = 0;
    return (typeof rkRun === "function" ? rkRun() : Promise.resolve(null)).then(function (r) { n = r && r.rows ? r.rows.length : 0; return egScanRun(); }).then(function (s) { var g = s && s.rows ? s.rows.filter(function (x) { return x.b >= 65 && x.ch >= 62 && !x.lev; }).length : 0; if (!n && !(s && s.rows && s.rows.length)) throw new Error("종목 자료를 읽지 못했어요"); lvStamp("scan"); return { st: "ok", msg: "순위 " + n + "종목 · 스캔 " + ((s && s.rows) || []).length + "종목 · 체력 좋고 싼 구간 " + g + "종목" }; });
  } };

  AT_STEP.core = { t: "본질 · 변수 점검", lim: 2400000, ai: 1, run: function (R) {
    var o = off(); if (o) return o; if (typeof corePrompt !== "function") return { st: "skip", msg: "화면 파일이 없어요" };
    return Promise.all([dpKv("cfg:core:last"), typeof macroEnsure === "function" ? macroEnsure().catch(function () {}) : null, egEnsure(coreSyms()).catch(function () {})]).then(function (a) {
      return Promise.all(coreSyms().filter(coreIsStock).map(function (s) { return coreFund(s).catch(function () {}); })).then(function () { return a[0]; });
    }).then(function (old) {
      var on = coreVars().filter(function (v) { return v.on; }).map(function (v) { return v.id; }).sort().join(","), same = old && old.on === on, age = dpAge(old && old.at);
      if (old && old.j && !R.force && same && age < 6.5) return { st: "ok", msg: "지난 점검 그대로 (" + atMD(old.day) + ") · 켜진 변수 " + (on ? on.split(",").length + "개" : "없음") + " · 다음 점검은 일주일 뒤 또는 변수가 바뀌는 날" };
      return smClaude("core", corePrompt(), { json: true }).then(function (j) {
        var J = j.data && j.data.essence ? j.data : coreParse(j.text); if (!J || !J.essence) throw new Error("답에 꼭 필요한 칸(essence)이 없어요");
        J.sources = (J.sources || []).concat((j.sources || []).map(function (s) { return { t: s.t, u: s.u }; })).slice(0, 14); coreSave(J, ""); CORE.ans.on = on; CORE.ans.auto = 1; CORE.ans.model = j.model;
        var h = { day: smKstDay(), s: +J.essence.score || null, v: String(J.essence.verdict || "").slice(0, 10), on: on };
        return Promise.all([dpPut("cfg:core:last", CORE.ans, 120), dpKv("cfg:core:hist").then(function (H) { H = (H && H.list) || []; H = H.filter(function (x) { return x.day !== h.day; }).concat([h]).slice(-60); return dpPut("cfg:core:hist", { list: H }, 400); })]).then(function (k) { lvStamp("core"); return { st: k[0] ? "ok" : "warn", msg: (J.essence.verdict || "") + " · " + (J.essence.one || "") + (old && !same ? " · 변수가 바뀌어 새로 점검" : "") + (k[0] ? "" : " · 서버 저장 실패") }; });
      });
    });
  } };

  AT_STEP.an = { t: "종목 분석", lim: 4800000, ai: 1, run: function (R) {
    var o = off(); if (o) return o; var n = AT.cfg && AT.cfg.an != null ? +AT.cfg.an : 1; if (!n) return { st: "skip", msg: "설정에서 0건" };
    return arcLoad(true).then(function () {
      var L = dpDow() === 0 && !dpRecent(null, "macro", 6) ? [{ macro: 1, why: "일요일 — 다음 주를 앞두고 매크로 한 바퀴" }] : dpPick(n); if (!L.length) return { st: "ok", msg: "3주 안에 이미 본 종목뿐이라 오늘은 쉬어요" };
      var done = [], fails = [];
      return L.reduce(function (p, x) { return p.then(function () { return dpAnalyze(x).then(function (it) { done.push(it.name + (it.p && it.p.verdictSt ? " " + ({ ok: "긍정", bad: "부정", mid: "중립" }[it.p.verdictSt] || "") : "")); R.an = (R.an || []).concat([{ id: it.id, t: it.title, name: it.name, why: x.why }]); }).catch(function (e) { fails.push((x.macro ? "매크로" : anName(x.sym)) + ": " + e.message); if (atHopeless(e.message)) throw e; }); }); }, Promise.resolve()).then(function () { if (!done.length) throw new Error(fails.join(" / ")); lvStamp("an"); return { st: fails.length ? "warn" : "ok", msg: done.join(" · ") + (fails.length ? " / 못 한 것 — " + fails.join(" / ") : "") }; });
    });
  } };

  AT_STEP.cal = { t: "경제 일정 확인", lim: 2400000, ai: 1, run: function (R) {
    var o = off(); if (o) return o;
    return dpKv("cfg:cal").then(function (C) {
      if (C && C.ev && dpAge(C.at) < 6.5 && !R.force) return { st: "ok", msg: "지난 확인 " + atMD(C.day) + " · " + C.ev.length + "건 · 매주 새로 확인" };
      var t0 = pubToday(), t1 = new Date(Date.parse(t0) + 60 * 86400e3).toISOString().slice(0, 10), yr = !C || !C.yrAt || dpAge(C.yrAt) > 27 || R.force, t2 = yr ? new Date(Date.parse(t0) + 400 * 86400e3).toISOString().slice(0, 10) : t1, big = function (e) { return /FOMC|금통위|휴장/.test(e.t); }, have = PUB_CAL.filter(function (e) { return !e.auto && e.d >= t0 && (e.d <= t1 || (yr && big(e) && e.d <= t2)); });
      return smClaude("cal", "[기간] " + t0 + " ~ " + t1 + " (한국 날짜)\n" + (yr ? "[한 달에 한 번 하는 연간 확인] FOMC 결정 · 금통위 결정 · 국내와 미국 증시 휴장은 " + t2 + "까지 전부 넣는다(기관이 이미 발표한 것만). 임시공휴일과 바뀐 일정도 확인한다.\n" : "") + "\n[앱에 이미 있는 일정]\n" + (have.map(function (e) { return "- " + e.d + " " + cPlain(e.t) + (e.sure === false ? " (예정 · 확인 필요)" : ""); }).join("\n") || "(없음)"), { json: true }).then(function (j) {
        var ev = dpCalClean(j.data && j.data.events, t0, t2); if (!yr && C && C.ev) ev = ev.concat(C.ev.filter(function (e) { return e.d > t1 && big(e); })); if (!ev.length) throw new Error("주소까지 확인된 일정이 하나도 없어요");
        var rec = { day: t0, at: Date.now(), yrAt: yr ? Date.now() : C.yrAt, ev: ev, fix: ((j.data && j.data.fix) || []).slice(0, 8), model: j.model };
        return dpPut("cfg:cal", rec, 90).then(function (ok) { dpCalMerge(rec); lvStamp("cal"); return { st: ok && !rec.fix.length ? "ok" : "warn", msg: "60일 일정 " + ev.length + "건 확인" + (rec.fix.length ? " · 앱 목록과 다른 날짜: " + rec.fix.map(function (f) { return f.have + " → " + f.should; }).join(", ").slice(0, 240) : "") + (ok ? "" : " · 서버 저장 실패") }; });
      });
    });
  } };

  AT_STEP.anom = { t: "데이터 이상 원인", lim: 1500000, ai: 1, run: function () {
    var o = off(); if (o) return o; var Ms = (OPS.Ms || []).filter(function (M) { return !M.err && ((M.stale || []).length || (M.spike || []).length); }); if (!Ms.length) return { st: "ok", msg: "늦거나 튄 종목이 없어요" };
    var L = []; Ms.forEach(function (M) { L.push("[" + ({ kr: "국내", us: "미국", coin: "코인" })[M.mk] + " · 마지막 거래일 " + (M.date || "-") + "]"); M.stale.slice(0, 12).forEach(function (s) { L.push("- 늦음 | " + s.sym + " | " + briefName(s) + " | 마지막 값 " + (s.lastT ? new Date(s.lastT + 9 * 3600e3).toISOString().slice(0, 10) : "-")); }); M.spike.slice(0, 12).forEach(function (s) { L.push("- 급변 | " + s.sym + " | " + briefName(s) + " | 하루 " + (s.ret1 * 100).toFixed(1) + "%"); }); });
    return smClaude("anomaly", L.join("\n") + "\n\n데이터 출처: 야후 파이낸스 일봉", { json: true }).then(function (j) { var I = ((j.data && j.data.items) || []).slice(0, 20); DP.anom = { day: smKstDay(), at: Date.now(), items: I, note: (j.data && j.data.note) || "" }; return dpPut("cfg:anom", DP.anom, 14).then(function () { var act = I.filter(function (x) { return /상장폐지|심볼변경|거래정지|분할/.test(x.kind || ""); }); return { st: act.length ? "warn" : "ok", msg: act.length ? "손볼 종목 — " + act.map(function (x) { return x.sym + " " + x.kind + ": " + x.action; }).join(" / ") : (DP.anom.note || I.length + "종목 확인 · 손볼 것 없음") }; }); });
  } };

  AT_STEP.retro = { t: "분석 회고", lim: 1800000, ai: 1, run: function (R) {
    var o = off(); if (o) return o; if (dpDow() !== 0 && !R.force) return { st: "skip", msg: "일요일에만" };
    return arcLoad(true).then(function (I) { var n = (I || []).filter(function (x) { return x.sym && Date.now() - x.at > 20 * 86400e3; }).length; if (n < 3) return { st: "ok", msg: "결과를 채점할 만큼 지난 분석이 아직 " + n + "건 — 3건부터 돌아봐요" };
      return smClaude("retro", anRetroInput(), { json: true, web: false }).then(function (j) { AN_RETRO = Object.assign({ at: Date.now(), model: j.model }, j.data || {}); try { localStorage.setItem("sm.retroRules", JSON.stringify(AN_RETRO)); } catch (e) {} return dpPut("cfg:retro", AN_RETRO, 120).then(function () { return { st: "ok", msg: AN_RETRO.summary || AN_RETRO.stats || "회고를 새로 썼어요" }; }); }); });
  } };

  AT_STEP.audit = { t: "과거 데이터 전체 점검", lim: 120000, run: function (R) {
    var o = off(); if (o) return o; if (dpDow() !== 0 && !R.force) return { st: "skip", msg: "일요일에만" };
    return fetch("/api/cron-snapshot?audit=1", { headers: { "x-owner": dpTok() }, cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.checked) throw new Error((j && j.error) || "응답 없음"); var S = j.serious || []; DP.audit = { at: Date.now(), checked: j.checked, serious: S.slice(0, 40), why: S.slice(0, 40).map(function (s) { return (j.report[s] || []).filter(function (x) { return !/^split-ok/.test(x); })[0] || ""; }) }; return dpPut("cfg:audit", DP.audit, 40).then(function () { return { st: "ok", msg: j.checked + "종목 점검 · 다시 볼 종목 " + S.length + "개" + (S.length ? " (" + S.slice(0, 6).map(anName).join(", ") + (S.length > 6 ? " 외" : "") + ")" : "") }; }); });
  } };

  /* 구루: 발언이 오래된 사람부터 하루 몇 명씩, 새 13F 해석이 빈 사람 먼저 → 새 내용이 쌓이면 종합까지 */
  AT_STEP.guru = { t: "구루 발언 · 13F 해석 · 종합", lim: 5400000, ai: 1, run: function () {
    if (AT.cfg && AT.cfg.guru === false) return { st: "skip", msg: "설정에서 꺼 둠" }; var n = AT.cfg && AT.cfg.guruN != null ? +AT.cfg.guruN : 4, g = function (b) { return smDailyPost(Object.assign({ _op: "guru" }, b)); };
    return Promise.all([dsEnsure(true), gxAiLoad(true), g({ jobstatus: 1 })]).then(function (a) {
      var S = a[2] || {}, on = S.cfg && S.cfg.auto ? null : g({ jobcfg: { auto: true, what: "both" }, profiles: gxProfiles(Object.keys(GX_P)) });
      var T = Object.keys(GX_P).map(function (id) { var t = gxTodo(id), N = (GXA.doc.notes || {})[id] || {}; return { id: id, t: t, at: N.at || 0, need: t.todo ? 2 : dpAge(N.at) > 21 ? 1 : 0 }; }).filter(function (x) { return x.need && x.t.k !== "no13f"; }).sort(function (x, y) { return y.need - x.need || x.at - y.at; });
      var ids = T.slice(0, n).map(function (x) { return x.id; }), left = Math.max(0, T.length - ids.length);
      return Promise.resolve(on).then(function () {
        if (S.job && !S.done && !S.stale) return { got: 0, msg: "앞서 부탁한 묶음이 아직 도는 중" }; if (!ids.length) return { got: 0, msg: "모두 최신이에요" };
        return g({ job: { ids: ids, what: "both", lanes: 2, profiles: gxProfiles(ids) } }).then(function (j) { if (!j || !j.ok) throw new Error((j && (j.msg || j.reason)) || "시작하지 못했어요"); return atUntil2(function () { return g({ jobstatus: 1 }).then(function (x) { return x && x.job && (x.done || x.stale) ? x : null; }); }, 4200000, 12000); }).then(function (x) { if (!x) return { got: 0, bad: 1, msg: "70분 안에 끝나지 않아 다음 시각에 이어 받아요" }; var ok = ids.filter(function (id) { return x.res && x.res[id] && /ok|done/.test(x.res[id].state || ""); }), no = ids.filter(function (id) { return ok.indexOf(id) < 0; }); return { got: ok.length, bad: no.length, msg: "새로 읽은 사람 " + ok.map(gyNmSafe).join(", ") + (no.length ? " · 못 읽은 사람 " + no.map(gyNmSafe).join(", ") : "") + (left ? " · 남은 " + left + "명은 내일부터 차례로" : "") }; });
      });
    }).then(function (r) {
      return gxAiLoad(true).then(function (D) { var s = D && D.sum, newest = 0; Object.keys((D && D.ai) || {}).concat(Object.keys((D && D.notes) || {})).forEach(function (id) { newest = Math.max(newest, ((D.ai || {})[id] || {}).at || 0, ((D.notes || {})[id] || {}).at || 0); });
        var due = newest && (!s || (newest > s.at && dpAge(s.at) > 5)); if (!due) return r;
        return g({ sum: 1, ctx: gxSumCtx(), people: gxPeople() }).then(function (j) { r.msg += j && j.ok ? " · 종합 새로 씀: " + ((j.sum && j.sum.head) || "") : " · 종합은 못 씀(" + ((j && (j.msg || j.reason)) || "응답 없음") + ")"; if (!(j && j.ok)) r.bad = 1; return r; }); });
    }).then(function (r) { lvStamp("guru"); return { st: r.bad ? "warn" : "ok", msg: r.msg }; });
  } };

  /* 실적: 새로 나온 것 + 아직 자료가 없는 것을 하루 몇 종목까지 차례로 */
  AT_STEP.follow = { t: "실적 팔로업", lim: 9000000, ai: 1, run: function () {
    if (AT.cfg && AT.cfg.follow === false) return { st: "skip", msg: "설정에서 꺼 둠" }; var max = AT.cfg && AT.cfg.followN != null ? +AT.cfg.followN : 3; if (!max) return { st: "skip", msg: "설정에서 0종목" };
    var fp = function (p) { return smDailyPost(Object.assign({ _op: "follow" }, p)); }, did = [], bad = [], left = 0;
    return fp({ status: 1 }).then(function (S) {
      if (!S || !S.ok) throw new Error((S && (S.msg || S.reason)) || "상태를 읽지 못했어요");
      var due = (S.due || []).concat(S.miss || []).filter(function (x) { return !x.tried; }), L = due.slice(0, max); left = due.length - L.length; if (!L.length) return { st: "ok", msg: "오늘 새로 반영할 실적이 없어요" + (S.plan && S.plan[0] ? " · 다음 " + S.plan[0].s + " " + (S.plan[0].day || "") : "") };
      return L.reduce(function (p, x) { return p.then(function () { return fp({ run: x.s }).then(function (j) { if (!j || !j.ok) { bad.push(x.s + " — " + ((j && (j.msg || j.reason)) || "시작하지 못함")); return; } var t0 = Date.now(); return atUntil2(function () { return fp({ status: 1 }).then(function (k) { if (k && k.running) return null; var r = ((k && k.runs) || []).filter(function (y) { return y.s === x.s && y.at > t0 - 60000; })[0]; return r || null; }); }, 3000000, 15000).then(function (r) { if (!r) bad.push(x.s + " — 50분 안에 끝나지 않아 뒤에서 이어 받아요"); else if (r.ok) did.push(x.s); else bad.push(x.s + " — " + (r.msg || "이유 없음")); }); }); }); }, Promise.resolve()).then(function () { lvStamp("follow"); return { st: bad.length ? (did.length ? "warn" : "bad") : "ok", msg: (did.length ? did.join(", ") + " 반영" : "") + (bad.length ? (did.length ? " / " : "") + "못 받은 것 " + bad.join(" / ") : "") + (left ? " · 남은 " + left + "종목은 내일" : "") }; });
    });
  } };

  AT_PLAN.morning = ["boot", "data", "krx", "verify", "world", "daily", "report", "cards", "copy", "scan", "core", "an", "cal", "anom", "retro", "audit", "guru", "follow"];
  AT_PLAN.coin = ["boot", "data", "cards", "copy"];
  AT_PLAN.close = ["boot", "data", "krx", "verify", "world", "cards", "copy", "scan"];
  /* 저녁(국내 마감)에는 시장 · 세계 정리를 저녁판으로 새로 쓴다 */
  var world0 = AT_STEP.world.run; AT_STEP.world.run = function (R) { if (R.slot !== "close") return world0(R); if (R.krOff) return { st: "skip", msg: "오늘 국내 종가가 없어 아침 정리를 그대로 둬요" }; var f = R.force; R.force = true; var p = Promise.resolve(world0(R)); return p.finally(function () { R.force = f; }); };
  AT_SLOT.morning.d = "미국 마감 · 정리 · 카드 · 순위 · 분석 · 구루 · 실적"; AT_SLOT.close.d = "국내 종가 · 수급 · 저녁판 정리 · 마감 카드";
})();
function gyNmSafe(id) { return (typeof GX_NM !== "undefined" && GX_NM[id]) || id; }

/* ---------- 종목 고르기 · 분석 한 건 ---------- */
function dpRecent(sym, mod, days) { return arcItems().some(function (x) { return (sym ? x.sym === sym : !x.sym && x.mod === mod) && dpAge(x.at) < days; }); }
function dpPick(n) {
  var out = [], seen = {}, add = function (s, why) { if (!s || seen[s] || !coreIsStock(s) || dpRecent(s, null, 21)) return; seen[s] = 1; out.push({ sym: s, why: why }); };
  var iss = []; try { iss = (briefState.issues || []).filter(function (x) { return x.sym && coreIsStock(x.sym); }); } catch (e) {}
  var S = (typeof egScanLoad === "function" && egScanLoad()) || { rows: [] }, good = S.rows.filter(function (r) { return !r.lev && r.b >= 65 && r.ch >= 55; }), odd = dpDow() % 2;
  var A = function () { iss.slice(0, 3).forEach(function (x) { add(x.sym, "오늘 이슈 — " + cPlain(x.title)); }); }, B = function () { good.slice(0, 12).forEach(function (r) { add(r.s, "전 종목 스캔 상위 — 체력 " + Math.round(r.b) + " · 싼 정도 " + Math.round(r.ch)); }); };
  if (odd) { A(); B(); } else { B(); A(); } (typeof FU !== "undefined" && FU.list ? FU.list : ["NVDA", "AAPL", "MSFT", "GOOGL", "005930.KS", "000660.KS"]).forEach(function (s) { add(s, "실적을 지켜보는 종목 — 3주 넘게 분석이 없었어요"); });
  return out.slice(0, n);
}
/* 화면의 '이 종목 풀세트 분석'과 같은 순서를 화면 없이 — 앱 데이터 → 분석 → 검사관 재검토 → 보관함 */
function dpAnalyze(x) {
  var keep = { mod: AN.mod, sym: AN.sym, out: AN.out, outKey: AN.outKey, pScope: AN.pScope }, back = function () { AN.mod = keep.mod; AN.sym = keep.sym; AN.out = keep.out; AN.outKey = keep.outKey; AN.pScope = keep.pScope; };
  AN.mod = x.macro ? "macro" : "biz"; AN.sym = x.macro ? null : x.sym; AN.pScope = x.macro ? "module" : "full"; var t1 = "", src = [], O = null;
  var mods = AN_MODS.filter(function (m) { return x.macro ? m.id === "macro" : m.need === "stock"; });
  return Promise.all([anAllOuts(mods), AN.sym && typeof arcContext === "function" ? Promise.resolve(arcContext(AN.sym, null, 4)).catch(function () { return ""; }) : ""]).then(function (r) {
    var outs = r[0]; outs._ctx = r[1]; O = x.macro ? outs.macro : outs.biz; if (!O) throw new Error("앱 데이터를 만들지 못했어요"); AN.out = O; AN.outKey = AN.mod + ":" + (AN.sym || "");
    return smClaude("analyst", x.macro ? anPromptModule(mods[0], O, { ctx: "" }) : anPromptFull(outs));
  }).then(function (j) {
    t1 = j.text || ""; src = j.sources || []; if (!/##\s*(카드형|서술형)/.test(t1)) { if (t1.replace(/\s+/g, "").length > 400) t1 = "## 서술형\n" + t1; else throw new Error("답이 비어 있어요(" + (j.stop || "?") + ")"); }
    return smClaude("inspect", anPromptInspector(x.macro ? O : null, t1)).then(function (k) { (k.sources || []).forEach(function (s) { if (!src.some(function (y) { return y.u === s.u; })) src.push(s); }); return k.text || ""; }).catch(function () { return ""; });
  }).then(function (t2) {
    var text = anAutoMerge(t1, t2, src), P = anParse(text), m = anMod();
    return arcSave({ kind: "analyst", mod: m.id, modName: m.t, sym: AN.sym, name: AN.sym ? anName(AN.sym) : m.t, title: P.title || (AN.sym ? anName(AN.sym) + " 종합 분석" : m.t), text: text, scope: AN.pScope, p: P, snap: anSnap(O), tags: ["자동"], note: x.why || "" });
  }).then(function (it) { back(); return it; }, function (e) { back(); throw e; });
}

/* ---------- 경제 일정: 확인된 것만 받아 앱 목록에 끼운다 ---------- */
function dpCalClean(L, t0, t1) {
  var seen = {}, s = function (v, n) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n); };
  return (Array.isArray(L) ? L : []).map(function (e) { return { d: s(e && e.d, 10), time: /^\d{1,2}:\d{2}$/.test(String((e && e.time) || "")) ? e.time : "", t: s(e && e.t, 34), k: /^(us|kr|hol|er)$/.test(e && e.k) ? e.k : "us", mk: e && e.mk === "kr" ? "kr" : "us", n: s(e && e.n, 60), sure: e && e.sure === true, src: s(e && e.src, 24), url: /^https?:\/\//.test(String((e && e.url) || "")) ? String(e.url).slice(0, 300) : "" }; })
    .filter(function (e) { if (!/^\d{4}-\d{2}-\d{2}$/.test(e.d) || e.d < t0 || e.d > t1 || e.t.length < 2 || !e.url) return false; var k = e.d + e.t.replace(/\s/g, ""); if (seen[k]) return false; seen[k] = 1; return true; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }).slice(0, 80);
}
function dpCalKey(t) { t = String(t).replace(/[^가-힣A-Za-z0-9]/g, ""); var m = t.match(/FOMC|금통위|CPI|PCE|PPI|GDP|고용보고서|소매판매|ISM제조|ISM서비스|휴장|조기폐장|동시만기|옵션만기|수출입|잠정실적/); return m ? m[0] : t.slice(0, 10); }
function dpCalMerge(C) {
  if (!C || !C.ev || typeof PUB_CAL === "undefined") return 0; for (var i = PUB_CAL.length - 1; i >= 0; i--) if (PUB_CAL[i].auto) PUB_CAL.splice(i, 1);
  var add = 0; C.ev.forEach(function (e) {
    var fl = e.mk === "kr" ? "🇰🇷" : "🇺🇸", k = dpCalKey(e.t), same = PUB_CAL.filter(function (x) { return x.d === e.d && x.t.indexOf(fl) >= 0 && dpCalKey(x.t) === k; })[0];
    if (same) { if (e.sure) same.sure = true; if (!same.src || !same.url) { same.src = same.src || e.src; same.url = e.url; } if (!same.n && e.n) same.n = (e.time ? e.time + " 발표 · " : "") + e.n; return; }
    PUB_CAL.push({ d: e.d, t: fl + " " + e.t, k: e.k === "er" ? e.mk : e.k, n: (e.time ? e.time + (e.k === "hol" ? "" : " 발표") + (e.n ? " · " : "") : "") + e.n, src: e.src, url: e.url, sure: e.sure, auto: 1 }); add++;
  });
  /* 기관 발표로 확인한 날짜와 어긋나는 옛 항목은 뺀다(같은 나라 · 같은 지표가 12일 안에 따로 있을 때). 연준이 일정을 바꾸는 일이 실제로 있다 */
  var ok = {}; C.ev.forEach(function (e) { if (e.sure && /FOMC|금통위|CPI|PCE|PPI|GDP|고용보고서|소매판매|ISM/.test(e.t)) { var k = (e.mk === "kr" ? "🇰🇷" : "🇺🇸") + dpCalKey(e.t); (ok[k] = ok[k] || []).push(e.d); } });
  for (var q = PUB_CAL.length - 1; q >= 0; q--) { var y = PUB_CAL[q]; if (y.auto || y.k === "hol") continue; var D = ok[(y.t.indexOf("🇰🇷") >= 0 ? "🇰🇷" : "🇺🇸") + dpCalKey(y.t)]; if (D && D.indexOf(y.d) < 0 && D.some(function (d) { return Math.abs(Date.parse(d) - Date.parse(y.d)) <= 12 * 86400e3; })) PUB_CAL.splice(q, 1); }
  PUB_CAL.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }); DP.calAt = C.at; return add;
}

/* ============================================================ 늘 최신으로 — 켜 둔 화면 · 다시 돌아온 화면
   5분마다(화면이 보일 때만) 서버의 수집 시각과 정리 시각을 한 번 물어보고, 내가 들고 있는 것보다 새로우면 그 자료만 다시 읽어 지금 화면을 다시 그린다.
   글을 쓰는 중이거나, 창이 열려 있거나, 작업이 도는 중이면 미뤘다가 다음에 바꾼다.
   ============================================================ */
var LV = { at: 0, stamp: null, busy: false, wait: null, last: 0 };
function lvOwner() { return typeof isOwner === "function" && isOwner(); }
function lvStamp(k) { if (!lvOwner()) return Promise.resolve(); LV.q = (LV.q || Promise.resolve()).then(function () { return dpKv("cfg:live").then(function (S) { S = S || {}; S[k] = Date.now(); if (LV.stamp) LV.stamp[k] = S[k]; return dpPut("cfg:live", S, 60); }); }).catch(function () {}); return LV.q; }
function lvBusy() { var a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== "shQ") return true; if (typeof AT !== "undefined" && AT.run) return true; if (document.querySelector(".modalWrap:not(.hidden) .modalBox, #clDrawer.open")) return true; return !!(typeof BRIEF_BUSY !== "undefined" && BRIEF_BUSY); }
/* 시세 · 시장 자료를 새로 읽는다(화면은 건드리지 않음) */
function lvReload() {
  try { if (typeof smCacheClear === "function") smCacheClear("snapshot"); } catch (e) {}
  if (typeof DATA !== "undefined") { DATA.ready = null; DATA.recentPromise = null; DATA.recentData = null; }
  try { if (typeof DL_UNI !== "undefined") Object.keys(DL_UNI).forEach(function (k) { delete DL_UNI[k]; }); } catch (e) {}
  try { if (typeof MAC !== "undefined") MAC.doc = null; if (typeof DS !== "undefined") { DS.disc = null; DS.guru = null; } if (typeof IPO !== "undefined") IPO.doc = null; } catch (e) {}
  return dataReady().then(fetchRecent).then(function (r) {
    if (r && r.symbols && typeof briefState !== "undefined") briefState.recent = r; var u = function (m) { return typeof dlUniLoad === "function" ? dlUniLoad(m).catch(function () { return null; }) : null; };
    return Promise.all([u("us"), u("kr"), typeof macroEnsure === "function" ? macroEnsure().catch(function () {}) : null]);
  }).then(function () { try { if (lvOwner() && typeof opsCompute === "function") opsCompute(); } catch (e) {} return true; }).catch(function () { return false; });
}
var LV_MOD = {
  run: { on: ["auto", "ops", "report", "channel", "analyst", "onecard"], go: function () { AT.loaded = false; if (typeof RX !== "undefined") RX.idx = null; return atLoad(true); } },
  world: { on: ["world", "auto", "ops"], go: function () { try { localStorage.removeItem("sm.world"); } catch (e) {} WD.d = null; return wdLoad(); } },
  daily: { on: ["brief", "ops", "auto", "onecard", "report"], go: function () { try { Object.keys(BR_AI).forEach(function (k) { delete BR_AI[k]; }); SM_DAILY.full = null; } catch (e) {} return smDailyFetch(); } },
  scan: { on: ["analyst", "rank", "core"], go: function () { try { localStorage.removeItem("sm.scan"); localStorage.removeItem("sm.rank"); } catch (e) {} EGS.res = null; EGS.kv = 0; RK.res = null; RK.kv = 0; egScanLoad(); rkLoad(); return atWait(1500); } },
  core: { on: ["core"], go: function () { try { localStorage.removeItem("sm.core"); } catch (e) {} CORE.ans = null; coreLoadAns(); return atWait(1200); } },
  an: { on: ["analyst", "auto"], go: function () { return arcLoad(true); } },
  cal: { on: ["ops", "brief"], go: function () { return dpKv("cfg:cal").then(dpCalMerge); } },
  guru: { on: ["guru", "core"], go: function () { DS.guru = null; return Promise.all([dsEnsure(true), gxAiLoad(true)]); } },
  follow: { on: ["follow"], go: function () { return typeof fuSync === "function" ? fuSync() : null; } }
};
function lvDraw() {
  var y = window.scrollY, t = typeof currentTab !== "undefined" ? currentTab : "home"; try { if (t === "watch" && typeof switchWatchPane === "function") switchWatchPane(watchPane); else if (t === "ops" && typeof oxRender === "function") oxRender(); else if (t !== "single" && t !== "compare" && t !== "sim") switchTab(t); } catch (e) { console.warn("lv", e); }
  requestAnimationFrame(function () { window.scrollTo(0, y); });
}
function lvCheck(force) {
  if (LV.busy || document.hidden || (!force && Date.now() - LV.at < 60000)) return Promise.resolve(false); LV.busy = true; LV.at = Date.now();
  var own = lvOwner(), cur = (typeof DATA !== "undefined" && DATA.config && DATA.config.updated) || "";
  return Promise.all([fetch("/api/config?t=" + Math.floor(Date.now() / 300000)).then(function (r) { return r.json(); }).catch(function () { return null; }), own ? dpKv("cfg:live") : null]).then(function (a) {
    var C = a[0], S = a[1], newPx = !!(C && C.updated && cur && C.updated > cur), keys = []; if (S) { if (LV.stamp) Object.keys(S).forEach(function (k) { if (LV_MOD[k] && S[k] > (LV.stamp[k] || 0) + 1000) keys.push(k); }); LV.next = S; if (!LV.stamp) LV.stamp = S; }
    if (!newPx && !keys.length) return false; if (lvBusy()) { LV.at = 0; return false; }
    var here = typeof shCur === "function" ? shCur() : "", tab = typeof currentTab !== "undefined" ? currentTab : "", hit = newPx || keys.some(function (k) { return LV_MOD[k].on.indexOf(tab) >= 0 || LV_MOD[k].on.indexOf(here) >= 0; });
    return (newPx ? lvReload() : Promise.resolve()).then(function () { return Promise.all(keys.map(function (k) { return Promise.resolve().then(LV_MOD[k].go).catch(function () {}); })); }).then(function () { if (LV.next) LV.stamp = LV.next; LV.last = Date.now(); if (hit && !lvBusy()) { lvDraw(); if (typeof smToast === "function") smToast(newPx ? "새 시세를 반영했어요 — " + C.updated.slice(5, 16) + " 수집" : "새 정리를 반영했어요"); } return true; });
  }).catch(function () { return false; }).then(function (r) { LV.busy = false; return r; });
}
document.addEventListener("visibilitychange", function () { if (!document.hidden) lvCheck(); });
window.addEventListener("focus", function () { lvCheck(); });
setInterval(function () { lvCheck(true); }, 300000);

/* 처음 열 때: 서버에 있는 일정 · 이상 원인 · 회고 · 점검을 이 기기로 */
(function () {
  if (!lvOwner()) return;
  setTimeout(function () {
    /* 이 기기에 남은 옛 사본이 서버 것보다 오래됐으면 버리고 새로 읽는다 */
    dpKv("cfg:live").then(function (S) { S = S || {}; LV.stamp = S; var old = function (k) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v ? +v.at || 1 : 0; } catch (e) { return 0; } }, L = [];
      if (old("sm.scan") && S.scan > old("sm.scan") + 60000 || old("sm.rank") && S.scan > old("sm.rank") + 60000) L.push("scan"); if (old("sm.core") && S.core > old("sm.core") + 60000) L.push("core"); if (old("sm.world") && S.world > old("sm.world") + 60000) L.push("world");
      Promise.all(L.map(function (k) { return Promise.resolve().then(LV_MOD[k].go).catch(function () {}); })).then(function () { if (L.some(function (k) { return LV_MOD[k].on.indexOf(currentTab) >= 0; }) && !lvBusy()) lvDraw(); }); }); dpKv("cfg:cal").then(function (C) { if (dpCalMerge(C) && /^(ops|brief)$/.test(currentTab)) lvDraw(); });
    dpKv("cfg:anom").then(function (A) { DP.anom = A; }); dpKv("cfg:audit").then(function (A) { DP.audit = A; });
    dpKv("cfg:retro").then(function (R) { if (R && R.at && typeof AN_RETRO !== "undefined" && (!AN_RETRO || AN_RETRO.at < R.at)) AN_RETRO = R; });
    if (typeof krxLoad === "function" && !(KRX.data || krxCached())) krxLoad(false).then(function () { if (currentTab === "ops") lvDraw(); }).catch(function () {});
  }, 900);
})();
