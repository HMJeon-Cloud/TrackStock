// v13.70 실적 팔로업 자동 수집 — /api/channel?op=follow (POST). 새 서버 함수 · 새 크론 없음.
//   하는 일: 지켜보는 종목 가운데 '갱신할 때가 된' 종목을 골라 Claude API(웹 검색)로 분기 실적 자료(JSON)를 만들고 서버 보관함에 저장한다.
//   언제: ① 아침 수집(한국 09:00) 끝에 수집기가 이 주소를 한 번 부른다(CRON_SECRET) ② 운영자가 화면에서 '지금 확인' · 종목별 '지금 갱신'
//   자동으로 도는 때(v13.71): 실적 발표 다음 날 한국 아침만 (+ 콜 Q&A가 비었으면 하루 뒤 한 번, 발표가 밀렸으면 이틀 뒤 다시). 그 밖의 날은 확인만 하고 Claude를 부르지 않는다
//   자료가 없는 종목 · 원하는 종목은 화면에서 직접 받아온다(run: 종목)
//   비용 보호: 하루 FOLLOW_DAILY_MAX(기본 3)종목까지 · 같은 종목은 하루 한 번 · Claude 하루 상한(CLAUDE_DAILY_MAX)에도 같이 센다
//   저장: sm:kv:cfg:follow(목록 · 자동 켬/끔 — 화면이 씀) · sm:kv:cfg:follow:<종목>(자료) · sm:kv:cfg:followlog(기록 · 진행 중 표시 — 서버가 씀)
import { redisConf, redisCmd, setJsonGz, getJsonGzText, KEY } from "./_redis.js";
import { runClaude, followManualPrompt } from "./_claude.js";
import { useQueue, enqueue, aiReady, NO_AI } from "./_sub.js";
import { cleanFin, priceStats, calcFacts, naverText, finGaps, applyFinPatch } from "./_followcalc.js";
import { prTrim, prHtmlToText } from "./_followpr.js";
import { vizFacts, guideFacts } from "./_followviz.js";

const YEAR = 365 * 86400;
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const kstDay = (t) => new Date((t || Date.now()) + 9 * 3600e3).toISOString().slice(0, 10);
const okSym = (s) => typeof s === "string" && /^[A-Z0-9.\-]{1,12}$/.test(s);
async function kvGet(rc, k) { try { const t = await getJsonGzText(rc, "sm:kv:" + k); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
async function kvPut(rc, k, v) { await setJsonGz(rc, "sm:kv:" + k, v, YEAR); }

/* 자동으로 갱신할 때가 됐나 — 이유를 돌려준다(아니면 null). v13.71: 실적 발표 다음 날만 돈다.
   · 자료가 없는 종목은 자동으로 받지 않는다(화면에서 직접 '받아오기')
   · earnings: 다음 실적일이 지났다(발표 다음 날 한국 아침). 실적일을 모르면 지난 발표일 + 91일로 어림한다
   · qa: 발표 직후라 콘퍼런스콜 내용을 못 찾았을 때 하루 뒤 한 번
   · recheck: 실적일이 지났는데 새 분기가 아직 안 나왔을 때(일정 변경 등) 이틀 뒤 다시 — 최대 3번 */
const YMD = /^\d{4}-\d{2}-\d{2}$/;
export function followNext(d) {
  if (!d) return null; if (YMD.test(String(d.nextEarnings || ""))) return { day: d.nextEarnings, est: 0 };
  const r = String(d.reported || "").slice(0, 10); if (!YMD.test(r)) return null;
  return { day: new Date(Date.parse(r + "T00:00:00Z") + 91 * 86400e3).toISOString().slice(0, 10), est: 1 };
}
export function followDue(d, today) {
  if (!d || !d.quarter) return null;
  const saved = d.savedAt ? kstDay(d.savedAt) : "", nx = followNext(d);
  if (nx && today > nx.day && saved <= nx.day) return "earnings";
  if (d.qaRetry && saved < today) return "qa";
  if (d.recheck && YMD.test(d.recheck) && today >= d.recheck && saved < today) return "earnings";
  return null;
}
const WHY = { earnings: "실적 발표 다음 날 — 새 분기 반영", qa: "콘퍼런스콜 Q&A 보완", manual: "직접 요청 — 가장 최근 분기 자료" };

function buildInput(sym, prev, px, why) {
  const L = ["[종목] " + sym + (prev && prev.name ? " (" + prev.name + ")" : ""), "[이번 수집 이유] " + (WHY[why] || why)];
  if (px) L.push("[앱이 가진 가격] 종가 " + px.c + " (" + px.d + ") · 52주 고점(종가) " + px.hi + " · 고점 대비 " + ((px.c / px.hi - 1) * 100).toFixed(1) + "%");
  if (prev && prev.kpi && prev.kpi.length) {
    L.push("\n[지난번 자료] 분기 " + (prev.quarter || "") + " · 발표일 " + (prev.reported || "") + " · 판정 " + ((prev.verdict && prev.verdict.label) || ""));
    L.push("[지난번에 쓰던 KPI와 경고선 — 같은 항목 · 같은 경고선을 유지하고 값만 가장 최근 분기로. 더 새 분기가 나왔으면 지난번 '최근값'이 이번 '전분기'가 된다. 꼭 필요할 때만 항목을 더하거나 뺀다]");
    prev.kpi.forEach((k) => L.push("- " + k.n + " | 지난 최근값 " + k.cur + " | 경고선 " + k.warn));
    if (why === "qa") L.push("\n지난번에는 콘퍼런스콜 질의응답을 찾지 못했다. 이번에는 콜 전문 · 요약을 꼭 찾아 읽는다.");
  }
  return L.join("\n");
}
/* 깊이 단계 결과 다듬기 — 본문 · 표 · 증권사 목표가 */
function cleanDeep(o) {
  if (!o || typeof o !== "object") return null; const str = (v) => (v == null ? "" : String(v));
  const story = (Array.isArray(o.story) ? o.story : []).filter((x) => x && x.h && x.p).slice(0, 7).map((x) => ({ h: str(x.h).slice(0, 120), p: str(x.p).slice(0, 1400), so: str(x.so).slice(0, 300) }));
  const tables = (Array.isArray(o.tables) ? o.tables : []).filter((t) => t && Array.isArray(t.cols) && Array.isArray(t.rows) && t.cols.length >= 2 && t.rows.length).slice(0, 6).map((t) => ({ t: str(t.t).slice(0, 80), unit: str(t.unit).slice(0, 40), cols: t.cols.slice(0, 10).map(str), rows: t.rows.filter(Array.isArray).slice(0, 14).map((r) => r.slice(0, 10).map(str)), note: str(t.note).slice(0, 300) }));
  const targets = (Array.isArray(o.targets) ? o.targets : []).filter((t) => t && t.n && isFinite(+t.px) && +t.px > 0).slice(0, 14).map((t) => ({ n: str(t.n).slice(0, 40), px: +t.px, note: str(t.note).slice(0, 60) }));
  const insight = (Array.isArray(o.insight) ? o.insight : []).filter((x) => x && x.h && x.p).slice(0, 6).map((x) => ({ h: str(x.h).slice(0, 120), p: str(x.p).slice(0, 1200), so: str(x.so).slice(0, 300) }));
  const vw = o.view && typeof o.view === "object" && (o.view.think || o.view.conclusion) ? { title: str(o.view.title).slice(0, 80), think: str(o.view.think).slice(0, 900), path: (Array.isArray(o.view.path) ? o.view.path : []).map((x) => str(x).slice(0, 220)).filter(Boolean).slice(0, 4), conclusion: str(o.view.conclusion).slice(0, 500), flip: (Array.isArray(o.view.flip) ? o.view.flip : []).filter((x) => x && x.n).slice(0, 4).map((x) => ({ n: str(x.n).slice(0, 40), now: str(x.now).slice(0, 30), line: str(x.line).slice(0, 30), then: str(x.then).slice(0, 60) })) } : null;
  if (!story.length && !tables.length) return null;
  return { view: vw, insight, story, tables, targets, targetNote: str(o.targetNote).slice(0, 160), watch: o.watch && typeof o.watch === "object" ? { rule: str(o.watch.rule).slice(0, 300), now: str(o.watch.now).slice(0, 300) } : null };
}
function clean(o, sym, prev, why) {
  if (!o || typeof o !== "object") return null;
  if (!Array.isArray(o.kpi)) { const alt = o.kpis || o.KPI || o.KPIs; o.kpi = Array.isArray(alt) ? alt : o.kpi && typeof o.kpi === "object" ? Object.keys(o.kpi).map((k) => (typeof o.kpi[k] === "object" ? Object.assign({ n: k }, o.kpi[k]) : { n: k, cur: String(o.kpi[k]) })) : []; }
  o.kpi.forEach((k) => { if (k && !k.n) k.n = k.name || k.k || k.label || ""; });
  if (!o.quarter || !o.kpi.length) return null;
  o.sym = sym; ["summary", "val", "kpi", "risk", "series", "qa", "scen", "bull", "bear", "terms", "sources"].forEach((k) => { if (!Array.isArray(o[k])) o[k] = []; });
  const ST = { good: 1, warn: 1, bad: 1, info: 1 }, VT = { temp: 1, watch: 1, struct: 1, ok: 1 };
  o.kpi = o.kpi.slice(0, 18).filter((k) => k && k.n); o.kpi.forEach((k) => { if (!ST[k.state]) k.state = "info"; });
  o.risk = o.risk.slice(0, 10).filter((r) => r && r.n); o.risk.forEach((r) => { if (!VT[r.type]) r.type = "watch"; });
  if (!o.verdict || typeof o.verdict !== "object") o.verdict = { type: "watch", label: "", text: "" }; if (!VT[o.verdict.type]) o.verdict.type = "watch";
  o.series = o.series.filter((s) => s && Array.isArray(s.x) && Array.isArray(s.y) && s.x.length === s.y.length && s.x.length >= 2).slice(0, 4);
  o.qa = o.qa.slice(0, 7).filter((q) => q && q.q && q.a);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(o.nextEarnings || ""))) o.nextEarnings = null;
  // 발표 직후라 콜 내용을 못 찾았으면 하루 뒤 한 번만 다시 본다
  const fresh = o.reported && /^\d{4}-\d{2}-\d{2}/.test(o.reported) && Date.now() - Date.parse(o.reported) < 6 * 86400e3;
  o.qaRetry = !o.qa.length && fresh && !(prev && prev.qaRetry && prev.quarter === o.quarter) ? 1 : 0;
  /* 실적일이 지나 돌았는데 분기가 그대로면(발표가 밀렸거나 아직 안 올라옴) 이틀 뒤 다시 — 최대 3번 */
  o.recheck = null; o.tries = 0;
  if (why === "earnings" && prev && prev.quarter === o.quarter) { o.tries = (prev.tries || 0) + 1; if (o.tries <= 3) o.recheck = kstDay(Date.now() + 2 * 86400e3); }
  /* 직접 붙여넣은 답에 본문 · 표가 같이 왔으면 다듬어 둔다 */
  const dp = cleanDeep(o); ["story", "tables", "targets", "insight"].forEach((k) => { o[k] = dp ? dp[k] : []; }); o.view = dp ? dp.view : null; if (dp) { o.targetNote = dp.targetNote; o.watch = dp.watch; }
  o.snap = (Array.isArray(o.snap) ? o.snap : []).filter((x) => x && x.k && x.v != null).slice(0, 8).map((x) => ({ k: String(x.k).slice(0, 30), v: String(x.v).slice(0, 30), s: String(x.s || "").slice(0, 60) }));
  o.savedAt = Date.now(); o.auto = why === "manual" ? 2 : 1; return o;
}

async function prices(rc, syms) {
  const out = {}; try { const t = await getJsonGzText(rc, KEY.recent); const S = (t && JSON.parse(t).symbols) || {};
    syms.forEach((s) => { const r = S[s]; if (!r || !r.c || !r.c.length) return; const n = r.c.length; let hi = 0; for (let i = Math.max(0, n - 252); i < n; i++) if (r.c[i] > hi) hi = r.c[i]; out[s] = { c: r.c[n - 1], hi, d: r.t ? new Date(r.t[n - 1] * 1000).toISOString().slice(0, 10) : "" }; }); } catch (e) {}
  return out;
}

/* 계산표의 결과를 자료에 합친다 — 코드가 계산한 것이 AI가 쓴 것보다 우선 */
export const CALC_V = 1432;   // 앱 계산 기준 번호 — 계산식이 바뀌면 올린다(옛 자료에 '다시 계산' 안내)
export function mergeFacts(d, F, note) {
  if (!F) return; const fin = note && note.fin ? cleanFin(note.fin) : null;
  if (F.px) { d.pxs = F.px; d.price = d.price || {}; d.price.base = F.px.px; d.price.baseDate = F.px.date; d.price.high = F.px.hi; d.price.highDate = F.px.hiDate; }
  if (F.ok) {
    d.viz = F.viz && F.viz.ok ? F.viz : null; if (d.x && d.x.guide && d.x.guide.length) d.guide = guideFacts(d.x.guide, fin);
    d.ctables = F.tables; d.kv = F.kv; d.calcWarn = F.warn; d.fillNote = F.fillNote || ""; d.sus = F.sus || []; d.calcV = CALC_V; if (note && note.check) d.dataCheck = note.check; d.checks = F.checks || []; d.decomp = F.decomp || null;
    const mine = (d.series || []).filter((s) => !F.series.concat(F.extra).some((x) => x.n === s.n)).slice(0, 2);
    d.series = F.series.concat(mine).slice(0, 4); d.extra = F.extra.slice(0, 4);
    const keep = (d.val || []).filter((v) => v && /선행|forward/i.test(v.k || "") && v.v != null);
    /* 선행 PER: AI가 못 채웠으면 계산표의 예상 EPS와 앱 종가로 */
    if (!keep.length && fin && fin.est && fin.est.eps && F.px) { const e = fin.est.eps.find((x) => x > 0); if (e) keep.push({ k: "선행 PER (" + fin.est.fy[fin.est.eps.indexOf(e)] + " 예상 EPS)", v: +(F.px.px / e).toFixed(1), unit: "배", lo: null, avg: null, hi: null, pct: null, lowGood: true, calc: 1 }); }
    d.val = keep.slice(0, 1).concat(F.val);
  }
  if (fin) {
    if (fin.targets.avg) { d.price.target = fin.targets.avg; d.price.targetN = fin.targets.n || d.price.targetN || null; d.price.targetNote = (fin.targets.asOf ? fin.targets.asOf + " · " : "") + (fin.src[1] || fin.src[0] || ""); }
    if (fin.targets.list.length) { d.targets = fin.targets.list; d.targetNote = "평균 " + (fin.targets.avg || "미확인") + (fin.targets.n ? " · " + fin.targets.n + "명" : "") + (fin.targets.asOf ? " · " + fin.targets.asOf : ""); }
    if (fin.rating && (fin.rating.buy != null || fin.rating.hold != null)) d.rating = fin.rating;
  }
  /* 시나리오 반영 주가 = 적용 EPS × 적용 배수 (코드 계산) */
  const base = d.price && d.price.base;
  (d.scen || []).forEach((s) => { const e = +s.eps, m = +s.mult; if (isFinite(e) && isFinite(m) && e > 0 && m > 0) { s.px = +(e * m).toFixed(2); if (base) s.gap = +(((s.px / base) - 1) * 100).toFixed(0); } else if (!(+s.px > 0)) { s.px = null; s.gap = null; } });
}

/* ---------- v13.80 3단계 수집: 조사 → 핵심 정리 → 깊이 ----------
   한 번의 함수 실행(300초)에 한 단계만 한다. 단계가 끝나면 같은 주소를 다시 불러(CRON_SECRET) 다음 단계로 넘긴다.
   조사 노트는 cfg:follownote:<종목>에 둔다 — 뒤 단계가 실패했을 때 하루 안에는 다시 검색하지 않고 노트부터 이어 간다(검색 비용을 두 번 쓰지 않게) */
const STEPS = { check: "1/4 재무 숫자 · 누락 재점검", data: "1/4 재무 숫자", research: "2/4 발표문 · 콜 조사", core: "3/4 판정 · KPI", deep: "4/4 본문 · 표", extra: "심화 자료 · 그림 재료", fill: "마무리 · 빈칸 채우기" };
/* v14.30 심화 자료 다듬기 — 모르는 키는 버리고 길이를 자른다. 숫자는 문자열로 온 것도 받아 준다 */
const XG = ["성장", "수익성", "수요·고객", "재고·현금", "밸류", "시장·리스크"];
export function cleanExtra(o) {
  if (!o || typeof o !== "object") return null; const S = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n), A = (v) => (Array.isArray(v) ? v : []), N = (v) => { if (v == null || v === "") return null; const x = typeof v === "number" ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, "")); return isFinite(x) ? x : null; };
  const kv = (a, n) => A(a).map((x) => (x && typeof x === "object" ? { k: S(x.k, 30), v: S(x.v, 40), s: S(x.s, 90) } : null)).filter((x) => x && x.k && x.v).slice(0, n), ls = (a, n, len) => A(a).map((x) => S(typeof x === "string" ? x : x && (x.t || x.p || x.h), len || 110)).filter(Boolean).slice(0, n);
  const x = {};
  x.guide = A(o.guide).map((g) => (g && typeof g === "object" ? { q: S(g.q, 14), lo: N(g.lo), hi: N(g.hi), mid: N(g.mid), act: N(g.act), gmGuide: N(g.gmGuide), gmAct: N(g.gmAct) } : null)).filter((g) => g && g.q && (g.mid != null || (g.lo != null && g.hi != null))).slice(0, 16);
  x.rev = A(o.rev).map((r) => (r && typeof r === "object" ? { p: S(r.p, 24), cur: N(r.cur), d7: N(r.d7), d30: N(r.d30), d90: N(r.d90) } : null)).filter((r) => r && r.p && r.cur != null && (r.d30 != null || r.d90 != null)).slice(0, 6); x.revNote = S(o.revNote, 120);
  x.kg = {}; A(o.kg).forEach((k) => { if (k && k.n) { const g = S(k.g, 10).replace(/\s/g, "").replace(/[·ㆍ\/,]/g, "·"); const hit = XG.find((t) => t === g) || XG.find((t) => g && t.indexOf(g.slice(0, 2)) === 0); if (hit) x.kg[S(k.n, 40)] = hit; } });
  x.biz = A(o.biz).map((b) => (b && typeof b === "object" ? { n: S(b.n, 24), d: S(b.d, 70), v: S(b.v, 24) } : null)).filter((b) => b && b.n).slice(0, 8); x.bizTitle = S(o.bizTitle, 60);
  x.engines = A(o.engines).map((e) => (e && typeof e === "object" ? { n: S(e.n, 30), h: S(e.h, 80), nums: kv(e.nums, 3) } : null)).filter((e) => e && e.n && e.h).slice(0, 3);
  x.qa = A(o.qa).map((q) => (q && typeof q === "object" ? { q: S(q.q, 70), who: S(q.who, 40), a: S(q.a, 110), quote: S(q.quote, 110) } : null)).filter((q) => q && q.q && q.a).slice(0, 3);
  x.qaMore = A(o.qaMore).map((q) => (q && typeof q === "object" ? { k: S(q.k, 14), v: S(q.v, 70) } : null)).filter((q) => q && q.k && q.v).slice(0, 4); x.qaRead = S(o.qaRead, 220);
  x.bull = ls(o.bull, 4); x.bear = ls(o.bear, 4);
  const nx = o.next && typeof o.next === "object" ? o.next : {}; x.next = { when: S(nx.when, 40), items: kv(nx.items, 4), good: ls(nx.good, 3, 80), bad: ls(nx.bad, 3, 80) };
  x.terms = A(o.terms).map((t) => (t && typeof t === "object" ? { t: S(t.t, 30), s: S(t.s, 30), d: S(t.d, 90) } : null)).filter((t) => t && t.t && (t.s || t.d)).slice(0, 16);
  const n = (x.guide.length ? 1 : 0) + (x.rev.length ? 1 : 0) + (x.biz.length ? 1 : 0) + (x.engines.length ? 1 : 0) + (x.qa.length ? 1 : 0) + (x.bull.length || x.bear.length ? 1 : 0) + (x.next.items.length || x.next.good.length ? 1 : 0) + (x.terms.length ? 1 : 0);
  if (!n) return null; x.n = n; return x;
}
/* v14.12 표 · KPI에 남은 "미확인" 칸 목록 — 마무리 단계가 이것만 다시 찾는다 */
const isMiss = (c) => c == null || /^\s*(미확인|확인 ?불가|n\/?a)\s*$/i.test(String(c));
export function gapsOf(d) {
  const G = [];
  (d.tables || []).forEach((t, ti) => { if (!t || t.calc || !Array.isArray(t.rows)) return; t.rows.forEach((r, ri) => { for (let ci = 1; ci < r.length; ci++) if (isMiss(r[ci])) G.push({ id: "t" + ti + "r" + ri + "c" + ci, what: '표 "' + t.t + '"' + (t.unit ? "(" + t.unit + ")" : "") + " · 지표 " + r[0] + " · " + ((t.cols || [])[ci] || "") + " — 같은 행의 확인된 값: " + (r.map((c, i) => (i && !isMiss(c) ? (t.cols || [])[i] + " " + c : "")).filter(Boolean).join(", ") || "없음") }); }); });
  (d.kpi || []).forEach((k, i) => { if (k && isMiss(k.prev) && !isMiss(k.cur)) G.push({ id: "k" + i + "p", what: "KPI " + k.n + " · 전분기 값 — 이번 분기 " + k.cur }); });
  return G.slice(0, 18);
}
export function applyFills(d, fills) {
  let n = 0; const src = [];
  (Array.isArray(fills) ? fills : []).forEach((f) => { if (!f || f.v == null) return; const v = String(f.v).trim().slice(0, 40); if (!v || isMiss(v) || !/\d/.test(v)) return; const id = String(f.id || "");
    let m = id.match(/^t(\d+)r(\d+)c(\d+)$/); if (m) { const t = (d.tables || [])[+m[1]], r = t && !t.calc && t.rows && t.rows[+m[2]]; if (r && isMiss(r[+m[3]])) { r[+m[3]] = v; n++; if (f.src) src.push(String(f.src).slice(0, 80)); } return; }
    m = id.match(/^k(\d+)p$/); if (m) { const k = (d.kpi || [])[+m[1]]; if (k && isMiss(k.prev)) { k.prev = v; n++; if (f.src) src.push(String(f.src).slice(0, 80)); } } });
  if (n) { d.fills = { n, at: Date.now(), src: Array.from(new Set(src)).slice(0, 6) }; }
  return n;
}
/* v13.90 1단계가 열어 볼 주소 — 분기 재무표를 그대로 싣는 공개 페이지. web_fetch 는 사용자 메시지에 있는 주소만 열 수 있어서 여기서 만들어 준다 (미국 상장 종목만) */
function dataUrls(sym) {
  if (!/^[A-Z][A-Z.\-]{0,6}$/.test(sym)) return [];
  const t = sym.toLowerCase().replace("-", "."), b = "https://stockanalysis.com/stocks/" + t + "/";
  return [["분기 손익계산서", b + "financials/?p=quarterly"], ["분기 재무상태표", b + "financials/balance-sheet/?p=quarterly"], ["분기 현금흐름표", b + "financials/cash-flow-statement/?p=quarterly"], ["분기별 배수(PE · PS · P/FCF)", b + "financials/ratios/?p=quarterly"], ["부문별 매출(분기)", b + "metrics/revenue-by-segment/"], ["애널리스트 예상 · 목표가", b + "forecast/"], ["통계", b + "statistics/"]];
}
async function chartOf(rc, sym) {
  const fix = (j) => (j && Array.isArray(j.c) && Array.isArray(j.t) && j.c.length ? { t: j.t[0] > 1e11 ? j.t.map((x) => Math.floor(x / 1000)) : j.t, c: j.c, sym } : null);
  /* v14.11 전체 기록(갱신이 느림) 뒤에 최근 400일 기록의 더 새 날짜를 이어 붙인다 — 계산표의 종가와 본문의 기준가가 같은 날이 되게 */
  let full = null, rec = null;
  try { const t = await getJsonGzText(rc, KEY.chart(sym)); full = fix(t ? JSON.parse(t) : null); } catch (e) {}
  try { const t = await getJsonGzText(rc, KEY.recent); const S = (t && JSON.parse(t).symbols) || {}; rec = fix(S[sym]); } catch (e) {}
  if (full && rec) { const lastT = full.t[full.t.length - 1]; rec.t.forEach((x, i) => { if (x > lastT + 43200 && rec.c[i] != null) { full.t.push(x); full.c.push(rec.c[i]); } }); }
  return full || rec;   // 과거 전체가 없으면 최근 400일로
}
/* 가격 통계 + 계산표: note.fin(1단계가 옮겨 적은 표)과 앱 가격으로 매 단계 다시 계산한다(가벼운 계산) */
async function factsOf(rc, sym, note) {
  const h = await chartOf(rc, sym), bsym = /\.K[SQ]$/.test(sym) ? "^KS11" : "QQQ", b = h ? await chartOf(rc, bsym) : null;
  const px = h ? priceStats(h, b) : null; if (px && b) px.bench = bsym === "QQQ" ? "나스닥100(QQQ)" : "코스피";
  const fin = note && note.fin ? cleanFin(note.fin) : null, F = calcFacts(fin, px, (note && note.naver) || "");
  try { if (fin && F) F.viz = vizFacts(fin, h, b, px && px.bench ? px.bench : ""); } catch (e) { if (F) F.vizErr = String(e.message).slice(0, 80); }
  /* 그림 자료의 핵심 숫자를 계산표 글에도 붙인다 — 본문이 같은 숫자를 쓰게 */
  try { const V = F && F.viz; if (V && V.ok && F.text) { const L = [];
    if (V.gauge) L.push("", "■ 배수의 3년 위치 (월말 종가 기준 · 코드 계산 · 기준 " + V.asOf.m + " " + V.cur + V.asOf.p + ")", ...V.gauge.map((g) => g.k + ": 지금 " + g.v + g.unit + " · 3년 " + g.lo + "~" + g.hi + " · 평균 " + g.avg + " · " + g.pos + (g.side === "cheap" ? " (싼 쪽)" : g.side === "dear" ? " (비싼 쪽)" : "")));
    if (V.fair) L.push("3년 평균 " + V.fair.k + " " + V.fair.avg + "배를 다시 받는다면 " + V.cur + V.fair.px + " (지금 대비 " + (V.fair.gap > 0 ? "+" : "") + V.fair.gap + "%) — 목표가가 아니라 기준선");
    if (V.rel && V.rel.all) L.push("", "■ " + (V.rel.bench || "벤치마크") + " 대비 (월수익률 · 코드 계산)", "최근 " + V.rel.n + "개월 중 앞선 달 " + V.rel.win + "개월 · 상관 " + V.rel.all.corr + (V.rel.y1 ? " → 최근 12개월 " + V.rel.y1.corr : "") + " · 베타 " + V.rel.all.beta + (V.rel.y1 ? " → " + V.rel.y1.beta : "") + " · 월말 고점 대비 " + V.rel.gapS + "% (벤치마크 " + V.rel.gapB + "%)");
    if (V.sens) L.push("", "■ 민감도 (코드 계산 · 배수 고정 가정)", ...V.sens.items.map((x) => x.n + " → 주당이익 ±" + x.dp + "%"));
    if (V.bridge) L.push("", "■ 영업이익 다리 " + V.bridge.q0 + " → " + V.bridge.q1 + " (코드 계산)", V.bridge.from + " → " + V.bridge.steps.map((x) => x.n + " " + (x.v > 0 ? "+" : "") + x.v).join(" · ") + " → " + V.bridge.to);
    if (L.length) F.text += "\n" + L.join("\n"); } } catch (e) {}
  return F;
}
async function chain(origin, body) {
  if (globalThis.SM_SUB) { globalThis.SM_SUB.chain("follow", body); return true; }   // v17.10 실행기 안이면 이어서 바로 다음 단계
  if (!origin || !process.env.CRON_SECRET) return false;
  /* 받은 쪽은 바로 '시작함'으로 답한다. 답이 늦어 끊은 경우(AbortError)는 요청이 이미 전달된 것으로 본다 — 실패로 기록해 두 실행이 엇갈리지 않게 */
  try { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 15000);
    const fr = await fetch(origin + "/api/channel?op=follow", { method: "POST", signal: ac.signal, headers: { "content-type": "application/json", authorization: "Bearer " + process.env.CRON_SECRET }, body: JSON.stringify(body) }).catch((e) => (e && e.name === "AbortError" ? { ok: true } : null));
    clearTimeout(tm); return !!(fr && fr.ok); } catch (e) { return false; }
}
async function loadLog(rc) { const log = (await kvGet(rc, "cfg:followlog")) || {}; if (!log.runs) log.runs = []; if (!log.tried) log.tried = {}; return log; }
const tokOf = (out) => (out && out.usage ? (out.usage.input_tokens || 0) + (out.usage.output_tokens || 0) : 0);

/* 한 단계 실행. st = { s, why, step, q('due'|null), depth, t0, tok, web } */
export async function followStep(st, origin) {
  const rc = redisConf(); if (!rc) return { ok: false, reason: "NO_REDIS" };
  if (!(await aiReady(rc))) return NO_AI; const key = "sub";
  const today = kstDay(), cmax = +(process.env.CLAUDE_DAILY_MAX || (globalThis.SM_SUB ? 150 : 60)), sym = st.s; let log = await loadLog(rc);
  /* v17.10 앱 서버에서는 직접 돌지 않고 내 Claude(구독) 대기열로 보낸다 — 이어지는 단계는 모두 실행기 안에서 돈다 */
  if (await useQueue(rc)) {
    const q = await enqueue(rc, "follow", { step: st }, { cron: 1, must: 1, task: "follow" }), later = q.wk === "later";
    log.running = { s: sym, at: Date.now(), t0: st.t0, why: st.why, step: st.step, wait: later ? 2 : 1, label: later ? "다음 자동 작업 때 시작해요" : "Claude를 깨우는 중 (1분쯤)" }; await kvPut(rc, "cfg:followlog", log);
    return { ok: true, started: true, later: later ? 1 : 0, msg: later ? "다음 자동 작업 때 받아요 — " + (q.msg || "") : "" };
  }
  const finish = async (ok, msg, extra) => {   // 기록을 남기고 진행 표시를 지운다. 자동 대기열이면 다음 종목으로
    log = await loadLog(rc); const rec = Object.assign({ at: Date.now(), s: sym, why: st.why, ok, msg: msg + (st.model ? " · 모델 " + String(st.model).replace(/^claude-/, "") + (st.fell ? " (" + st.fell + ")" : "") : ""), model: st.model || null, tok: st.tok || 0, web: st.web || 0, sec: Math.round((Date.now() - (st.t0 || Date.now())) / 1000) }, extra || {});
    log.tried[sym] = today; Object.keys(log.tried).forEach((k) => { if (log.tried[k] !== today) delete log.tried[k]; });
    const ym = today.slice(0, 7); if (!log.month || log.month.ym !== ym) log.month = { ym, n: 0, ok: 0, tok: 0 }; log.month.n++; if (ok) log.month.ok++; log.month.tok += rec.tok || 0;   // v14.11 이번 달 사용량
    log.runs.unshift(rec); log.runs = log.runs.slice(0, 30); log.running = null; log.last = Date.now(); await kvPut(rc, "cfg:followlog", log);
    if (st.q === "due" && (st.depth || 0) < 6) await chain(origin, { depth: (st.depth || 0) + 1 });
    return { ok: true, done: [rec] };
  };
  const mark = async () => { log.running = { s: sym, at: Date.now(), t0: st.t0, why: st.why, step: st.step, label: STEPS[st.step] }; await kvPut(rc, "cfg:followlog", log); };
  const next = async (step) => {   // 다음 단계로 넘긴다 — 못 넘기면(CRON_SECRET 없음 등) 여기서 이어서 하지 않고 알린다
    const st2 = Object.assign({}, st, { step }); log = await loadLog(rc); log.running = { s: sym, at: Date.now(), t0: st.t0, why: st.why, step, label: STEPS[step] }; await kvPut(rc, "cfg:followlog", log);
    if (await chain(origin, { step: st2 })) return { ok: true, next: step };
    return finish(false, STEPS[step] + " 단계로 넘어가지 못했어요 — Vercel 환경변수 CRON_SECRET을 확인해 주세요(조사 노트는 남아 있어 다시 누르면 이어서 해요)");
  };
  let cu = 0; try { cu = +(await redisCmd(rc, ["INCR", "sm:claude:" + today])) || 0; } catch (e) {}
  if (cu > cmax) return finish(false, "오늘 Claude 작업 횟수(" + cmax + "회)를 다 썼어요");
  await mark();
  const prev = await kvGet(rc, "cfg:follow:" + sym), left = () => Math.max(60000, 288000 - (Date.now() - st.t1));
  const fail = (out, what) => finish(false, STEPS[st.step] + " 실패 — " + ((out && (out.msg || out.reason)) || what || "알 수 없는 오류"));

  if (st.step === "fill") {   // 마무리: 남은 빈칸만 다시 찾는다. 실패해도 이미 저장한 리포트는 그대로다
    const cur = await kvGet(rc, "cfg:follow:" + sym); if (!cur) return finish(true, st.msg || "저장");
    const G = gapsOf(cur); if (!G.length) return finish(true, st.msg || "저장");
    let out; try { out = await runClaude({ task: "followG", input: "종목: " + sym + " · 분기: " + (cur.quarter || "") + " · 실적 발표일: " + (cur.earningsDate || cur.asOf || "") + "\n\n[빈칸 목록]\n" + G.map((g) => g.id + " | " + g.what).join("\n"), json: true, need: ["fills"], budgetMs: left() }, key, cu); } catch (e) { out = { ok: false, msg: String(e.message).slice(0, 120) }; }
    st.tok = (st.tok || 0) + tokOf(out); st.web = (st.web || 0) + ((out && out.searches) || []).length;
    const n = out && out.ok && out.data ? applyFills(cur, out.data.fills) : 0;
    if (n) { cur.savedAt = Date.now(); await kvPut(rc, "cfg:follow:" + sym, cur); }
    return finish(true, (st.msg || "저장") + " · 빈칸 " + G.length + "곳 중 " + n + "곳 채움" + (out && !out.ok ? "(다시 찾기 실패: " + String(out.msg || out.reason || "").slice(0, 60) + ")" : ""));
  }
  if (st.step === "data") {
    /* 1단계: 재무 사이트의 분기 표를 옮겨 적는다(판단 없음). 하루 안에 받아 둔 것이 있고 뒤 단계가 실패했던 거라면 건너뛴다 */
    const old = await kvGet(rc, "cfg:follownote:" + sym);
    if (old && !old.used && Date.now() - old.at < 24 * 3600e3 && !st.fresh && (old.fin || old.dataTried)) { st.reused = 1; if (st.ctx) { old.ctx = String(st.ctx).slice(0, 6000); await kvPut(rc, "cfg:follownote:" + sym, old); } delete st.ctx; return next(old.text ? (old.coreDone && prev && prev.quarter ? "deep" : "core") : "research"); }
    const urls = dataUrls(sym); let naver = "";
    try { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 12000); const fr = await fetch(origin + "/api/fund?symbol=" + encodeURIComponent(sym), { signal: ac.signal }).catch(() => null); clearTimeout(tm); if (fr && fr.ok) naver = naverText(await fr.json().catch(() => null)); } catch (e) {}
    const inp = "[종목] " + sym + (prev && prev.name ? " (" + prev.name + ")" : "") + "\n\n" + (urls.length ? "[열어 볼 주소 — 위에서부터]\n" + urls.map((u) => "- " + u[0] + ": " + u[1]).join("\n") : "[주소 없음] 이 종목은 정해진 주소가 없다. web_search로 분기 손익계산서 · 재무상태표 · 현금흐름표 · 컨센서스 · 목표가 표를 찾아 web_fetch로 연다.");
    /* v14.31 발표문 원문이 있으면 함께 준다 — 재무 사이트 표에 최신 분기가 비어 있을 때 원문의 재무제표(손익 · 재무상태 · 현금흐름)로 채우게 */
    const prD = await kvGet(rc, "cfg:followpr:" + sym), prDok = prD && prD.text && Date.now() - Date.parse(prD.date + "T00:00:00Z") < 100 * 86400e3;
    const inpPr = prDok ? "\n\n[발표문 원문 — 회사가 " + prD.date + "에 낸 실적 발표문. 재무 사이트의 표에 가장 최근 분기 칸이 비어 있거나 반올림돼 있으면, 이 원문의 재무제표 숫자를 그대로 옮겨 그 분기 칸을 채운다(단위를 맞춘다). 지난 분기들은 사이트 표를 쓴다. 이 원문보다 새 분기가 사이트에 있으면 원문은 쓰지 않는다]\n" + String(prD.text).slice(0, 36000) : "";
    let out; try { out = await runClaude({ task: "followF", input: inp + inpPr, json: true, need: ["q", "rows"], budgetMs: left() }, key, cu); } catch (e) { out = { ok: false, msg: String(e.message).slice(0, 160) }; }
    st.tok = (st.tok || 0) + tokOf(out); if (out && out.model) st.model = out.model; if (out && out.modelFell) st.fell = out.modelFell; st.web = (st.web || 0) + ((out && out.searches) || []).length;
    const fin = out && out.ok ? cleanFin(out.data) : null;
    st.fin = fin ? fin.q.length : 0; st.finMsg = fin ? "" : String((out && (out.msg || out.reason)) || "분기 표를 읽지 못함").slice(0, 80);
    await kvPut(rc, "cfg:follownote:" + sym, { at: Date.now(), ctx: String(st.ctx || "").slice(0, 6000), fin: fin ? out.data : null, dataTried: 1, dataRead: ((out && out.fetched) || []).length, naver, text: "", used: 0 });
    delete st.ctx;   // 노트에 넣었으니 다음 단계로 넘길 때는 들고 다니지 않는다
    /* v14.40 누락 재점검 — 표를 아예 못 읽었거나 빈칸이 남았으면 그 칸만 다시 찾는 단계를 한 번 거친다(빈칸이 없으면 건너뛰어 비용 없음) */
    if (process.env.FOLLOW_CHECK !== "0" && (!fin || finGaps(out.data, { prDate: prDok ? prD.date : "" }).must)) return next("check");
    return next("research");   // 표를 못 읽어도 멈추지 않는다 — 뒤 단계가 검색으로 채우고, 기록에 남긴다
  }
  if (st.step === "check") {
    const note = (await kvGet(rc, "cfg:follownote:" + sym)) || { at: Date.now(), text: "", used: 0 }, urls = dataUrls(sym);
    const prD = await kvGet(rc, "cfg:followpr:" + sym), prDok = prD && prD.text && Date.now() - Date.parse(prD.date + "T00:00:00Z") < 100 * 86400e3;
    const prTxt = prDok ? "\n\n[발표문 원문 — 회사가 " + prD.date + "에 낸 실적 발표문]\n" + String(prD.text).slice(0, 40000) : "";
    const urlTxt = urls.length ? "\n\n[다시 열 주소]\n" + urls.map((u) => "- " + u[0] + ": " + u[1]).join("\n") : "";
    let out, ck = { asked: 0, filled: 0, na: [], rej: [], added: [] };
    if (!note.fin) {   // 1차에 표를 통째로 못 읽음 → 같은 일을 한 번 더
      try { out = await runClaude({ task: "followF", input: "[종목] " + sym + (prev && prev.name ? " (" + prev.name + ")" : "") + "\n\n[알림] 앞선 시도에서 분기 표를 읽지 못했다. 주소가 열리지 않으면 곧바로 web_search로 같은 표를 찾아 연다." + (urls.length ? "\n\n[열어 볼 주소 — 위에서부터]\n" + urls.map((u) => "- " + u[0] + ": " + u[1]).join("\n") : "") + prTxt, json: true, need: ["q", "rows"], budgetMs: left() }, key, cu); } catch (e) { out = { ok: false, msg: String(e.message).slice(0, 160) }; }
      const fin = out && out.ok ? cleanFin(out.data) : null; if (fin) { note.fin = out.data; st.fin = fin.q.length; st.finMsg = ""; st.chk = "재무표 2차 시도로 읽음"; } else st.chk = "재무표 2차 시도도 실패";
      ck.retry = 1;
    } else {
      const G = finGaps(note.fin, { prDate: prDok ? prD.date : "" }); ck.asked = G.n;
      if (G.n) {
        try { out = await runClaude({ task: "followC", input: "[종목] " + sym + (prev && prev.name ? " (" + prev.name + ")" : "") + "\n\n[다시 찾을 것 — " + G.n + "건]\n" + G.text + urlTxt + prTxt, json: true, budgetMs: left() }, key, cu); } catch (e) { out = { ok: false, msg: String(e.message).slice(0, 160) }; }
        if (out && out.ok && out.data) { const before = JSON.stringify(note.fin), r = applyFinPatch(note.fin, out.data);
          if (!cleanFin(note.fin)) note.fin = JSON.parse(before);   // 합친 뒤 표가 깨지면 되돌린다
          else { ck.filled = r.filled; ck.rej = r.rej.slice(0, 8); ck.added = r.added.slice(0, 12); if (r.newQ) ck.newQ = r.newQ; }
          ck.na = (Array.isArray(out.data.na) ? out.data.na : []).map((x) => String(x).slice(0, 90)).slice(0, 14); }
        else ck.err = String((out && (out.msg || out.reason)) || "응답 없음").slice(0, 60);
        const G2 = finGaps(note.fin, { prDate: "" }); ck.left = G2.cells.length + G2.rows.length + G2.extra.length;
        st.chk = "누락 재점검 " + G.n + "건 중 " + (G.n - Math.min(G.n, ck.left + (G.newQ && !ck.newQ ? 1 : 0))) + "건 채움" + (ck.newQ ? "(새 분기 " + ck.newQ + " 추가)" : "") + (ck.left ? " · " + ck.left + "건은 못 채움(이유는 리포트의 '재무 숫자 누락 재점검'에)" : "") + (ck.err ? "(재점검 실패: " + ck.err + ")" : "");
        const f2 = cleanFin(note.fin); if (f2) st.fin = f2.q.length;
      }
    }
    st.tok = (st.tok || 0) + tokOf(out); st.web = (st.web || 0) + ((out && out.searches) || []).length; if (out && out.model) st.model = out.model;
    note.check = ck; note.dataRead = (note.dataRead || 0) + ((out && out.fetched) || []).length; await kvPut(rc, "cfg:follownote:" + sym, note);
    return next("research");
  }
  if (st.step === "research") {
    const old = (await kvGet(rc, "cfg:follownote:" + sym)) || { at: Date.now(), used: 0 };
    const F = await factsOf(rc, sym, old);
    /* v14.20 저장된 발표문 원문(8-K EX-99.1 등)이 있고 100일 안에 낸 것이면 1순위 근거로 함께 준다 */
    const pr = await kvGet(rc, "cfg:followpr:" + sym), prOk = pr && pr.text && Date.now() - Date.parse(pr.date + "T00:00:00Z") < 100 * 86400e3; if (prOk) st.pr = pr.date;
    const prIn = prOk ? "\n\n[발표문 원문 — 회사가 " + pr.date + "에 낸 실적 발표문(" + (pr.title || "8-K 첨부") + (pr.url ? " · " + pr.url : "") + "). 이미 받아 둔 것이니 다시 찾지 않는다. 숫자 · 가이던스 · 부문 표는 이 원문을 그대로 옮기고 출처를 (발표문)으로 적는다. 이 날짜보다 새 분기 실적이 이미 나왔다면 이 원문은 지난 분기 것이니 참고만 하고 새 발표문을 찾는다]\n" + String(pr.text).slice(0, 48000) : "";
    let out; try { out = await runClaude({ task: "followR", input: buildInput(sym, prev, null, st.why) + "\n\n[계산표 — 이미 확보한 숫자. 다시 찾지 않는다]\n" + (F.text || "(없음 — 이 경우 분기 숫자도 함께 찾아 노트 맨 앞에 표로 적는다)") + prIn, minText: 1500, finishAsk: "도구 사용은 여기까지. 지금까지 읽은 자료만으로, 처음에 정한 노트 형식(## 0. 기본 ~ ## 8. 확인하지 못한 것) 전체를 지금 바로 써 줘. 머리말 없이 '## 0. 기본'으로 시작한다. 못 찾은 항목은 '미확인'으로 둔다.", budgetMs: left() }, key, cu); } catch (e) { out = { ok: false, msg: String(e.message).slice(0, 160) }; }
    st.tok = (st.tok || 0) + tokOf(out); if (out && out.model) st.model = out.model; if (out && out.modelFell) st.fell = out.modelFell; st.web = (st.web || 0) + ((out && out.searches) || []).length;
    const text = out && out.ok ? String(out.text || "").trim() : "";
    if (text.length < 1200) return fail(out && !out.ok ? out : null, "조사 노트가 너무 짧아요(" + text.length + "자)" + (out ? " [멈춘 이유: " + (out.firstStop || out.stop || "?") + (out.finish ? " → 다시 쓰기 " + out.finish : out.tooShort ? " → 다시 쓸 시간이 모자랐어요" : "") + " · 검색 " + ((out.searches || []).length) + " · 원문 " + ((out.fetched || []).length) + " · 이어 받기 " + (out.turns || 0) + "번" + (text ? " · 받은 글: " + text.slice(0, 80).replace(/\s+/g, " ") : "") + "]" : "") + " · 재무표: " + (old.fin ? "읽음" : "못 읽음") + " — 다시 누르면 재무표는 건너뛰고 조사부터 이어서 해요");
    await kvPut(rc, "cfg:follownote:" + sym, Object.assign({}, old, { at: Date.now(), text: text.slice(0, 40000), links: (out.sources || []).slice(0, 10), fetched: (out.fetched || []).length + (old.dataRead || 0), nofetch: !!out.nofetch, model: out.model, used: 0 }));
    st.read = (out.fetched || []).length;
    return next("core");
  }
  const note = await kvGet(rc, "cfg:follownote:" + sym);
  if (!note || !note.text) return finish(false, "조사 노트가 없어요 — 다시 받아와 주세요");
  const F = await factsOf(rc, sym, note);
  const input = buildInput(sym, prev, null, st.why) + "\n\n[계산표 — 앱이 계산한 값. 1순위 근거]\n" + (F.text || "(없음)") + (note.ctx ? "\n\n[앱 분석 자료 — 가격의 자리 · 점수]\n" + note.ctx : "") + "\n\n[조사 노트]\n" + note.text;

  if (st.step === "core") {
    let out; try { out = await runClaude({ task: "follow", input, json: true, need: ["quarter", "kpi|kpis|KPI|KPIs"], budgetMs: left() }, key, cu); } catch (e) { out = { ok: false, msg: String(e.message).slice(0, 160) }; }
    st.tok = (st.tok || 0) + tokOf(out); if (out && out.model) st.model = out.model; if (out && out.modelFell) st.fell = out.modelFell;
    const data = out && out.ok ? clean(out.data, sym, prev, st.why) : null;
    if (!data) return fail(out, "KPI 목록이 비어 저장하지 않았어요");
    data.links = note.links || []; data.model = out.model; data.read = note.fetched || 0; data.deep = 0;
    mergeFacts(data, F, note);
    if (prev && prev.quarter === data.quarter && prev.story && prev.story.length) { ["story", "tables", "targets", "targetNote", "watch", "insight", "view", "x", "guide"].forEach((k) => { if (!(data[k] && (data[k].length || data[k].think)) && prev[k]) data[k] = prev[k]; }); }   // 깊이 단계가 실패해도 같은 분기의 지난 본문은 남긴다
    await kvPut(rc, "cfg:follow:" + sym, data); st.quarter = data.quarter; st.cut = out.truncated ? 1 : 0;
    return next("deep");
  }
  if (st.step === "deep") {
    const cur = await kvGet(rc, "cfg:follow:" + sym); if (!cur) return finish(false, "핵심 자료가 없어요 — 다시 받아와 주세요");
    let out; try { out = await runClaude({ task: "followD", input: input + "\n\n[이미 정한 판정] " + ((cur.verdict && cur.verdict.label) || "") + " · " + (cur.headline || ""), json: true, need: ["story|tables"], budgetMs: left() }, key, cu); } catch (e) { out = { ok: false, msg: String(e.message).slice(0, 160) }; }
    st.tok = (st.tok || 0) + tokOf(out); if (out && out.model) st.model = out.model; if (out && out.modelFell) st.fell = out.modelFell;
    const dp = out && out.ok ? cleanDeep(out.data) : null;
    /* 본문 단계만 실패했으면 노트를 남겨 둔다 — 하루 안에 다시 누르면 조사 · 판정을 건너뛰고 본문 단계만 다시 한다(토큰을 다시 쓰지 않게) */
    note.used = dp ? 1 : 0; note.coreDone = dp ? 0 : 1; await kvPut(rc, "cfg:follownote:" + sym, note);
    if (!dp) return finish(true, cur.quarter + " 저장 — 핵심만(본문 · 표는 실패: " + String((out && (out.msg || out.reason)) || "형식").slice(0, 140) + ") — 다시 누르면 본문 · 표 단계만 다시 해요", { part: 1 });
    if (cur.targets && cur.targets.length && !(dp.targets && dp.targets.length)) { dp.targets = cur.targets; dp.targetNote = cur.targetNote || dp.targetNote; }   // 1단계 표에서 온 목표가는 지우지 않는다
    Object.assign(cur, dp); cur.deep = 1; cur.savedAt = Date.now(); await kvPut(rc, "cfg:follow:" + sym, cur);
    const doneMsg = cur.quarter + " 저장 · " + (F.ok ? "재무표 " + F.q.length + "분기 계산" : "재무표 못 읽음(" + (st.finMsg || "검색으로 대신") + ")") + " · 본문 " + dp.story.length + "단락 · 표 " + (dp.tables.length + ((cur.ctables || []).length)) + "개" + (st.chk ? " · " + st.chk : "") + (st.pr ? " · 발표문 원문(" + st.pr + ") 사용" : "") + (note.fetched ? " · 원문 " + note.fetched + "건 읽음" : note.nofetch ? " · 원문 읽기 불가(검색 요약만)" : "") + (st.cut ? " · 핵심 답이 끊겨 일부 없음" : "");
    if (process.env.FOLLOW_EXTRA !== "0") { const stx = Object.assign({}, st, { step: "extra", msg: doneMsg }); log = await loadLog(rc); log.running = { s: sym, at: Date.now(), t0: st.t0, why: st.why, step: "extra", label: STEPS.extra }; await kvPut(rc, "cfg:followlog", log); if (await chain(origin, { step: stx })) return { ok: true, next: "extra" }; }
    const G = gapsOf(cur);
    if (G.length && process.env.FOLLOW_FILL !== "0") { const st2 = Object.assign({}, st, { step: "fill", msg: doneMsg }); log = await loadLog(rc); log.running = { s: sym, at: Date.now(), t0: st.t0, why: st.why, step: "fill", label: STEPS.fill }; await kvPut(rc, "cfg:followlog", log); if (await chain(origin, { step: st2 })) return { ok: true, next: "fill" }; }
    return finish(true, doneMsg + (G.length ? " · 빈칸 " + G.length + "곳 남음" : ""));
  }
  if (st.step === "extra") {   // v14.30 심화 자료: 가이던스 이력 · 추정치 변화 · 사업 지도 · 콜 문답 · 강세/신중 · 다음 체크포인트 · 용어. 실패해도 리포트는 그대로다
    const cur = await kvGet(rc, "cfg:follow:" + sym); if (!cur) return finish(true, st.msg || "저장");
    let out; try { out = await runClaude({ task: "followX", input: input + "\n\n[핵심 자료의 KPI 이름] " + (cur.kpi || []).map((k) => k.n).join(" / ") + "\n[이미 정한 판정] " + ((cur.verdict && cur.verdict.label) || "") + " · " + (cur.headline || ""), json: true, need: ["guide|biz|qa|next|terms|bull"], budgetMs: left() }, key, cu); } catch (e) { out = { ok: false, msg: String(e.message).slice(0, 120) }; }
    st.tok = (st.tok || 0) + tokOf(out);
    const x = out && out.ok ? cleanExtra(out.data) : null; let msg = st.msg || "저장";
    if (x) { cur.x = x; cur.guide = guideFacts(x.guide, note.fin ? cleanFin(note.fin) : null); cur.savedAt = Date.now(); await kvPut(rc, "cfg:follow:" + sym, cur); msg += " · 심화 자료 " + x.n + "종"; } else msg += " · 심화 자료 실패(" + String((out && (out.msg || out.reason)) || "형식").slice(0, 60) + ")";
    const G = gapsOf(cur);
    if (G.length && process.env.FOLLOW_FILL !== "0") { const st2 = Object.assign({}, st, { step: "fill", msg }); log = await loadLog(rc); log.running = { s: sym, at: Date.now(), t0: st.t0, why: st.why, step: "fill", label: STEPS.fill }; await kvPut(rc, "cfg:followlog", log); if (await chain(origin, { step: st2 })) return { ok: true, next: "fill" }; }
    return finish(true, msg + (G.length ? " · 빈칸 " + G.length + "곳 남음" : ""));
  }
  return finish(false, "알 수 없는 단계");
}

/* 시작: only 가 있으면 그 종목(직접 요청), 없으면 실적 다음 날이 된 종목 하나 */
export async function followStart(opt, origin) {
  opt = opt || {}; const rc = redisConf(); if (!rc) return { ok: false, reason: "NO_REDIS" };
  if (!(await aiReady(rc))) return NO_AI;
  const cfg = (await kvGet(rc, "cfg:follow")) || {}, today = kstDay(), log = await loadLog(rc);
  if (opt.only) { if (!okSym(opt.only)) return { ok: false, reason: "BAD_SYM" }; return followStep({ s: opt.only, why: "manual", step: "data", q: null, t0: Date.now(), t1: Date.now(), fresh: opt.fresh ? 1 : 0, ctx: String(opt.ctx || "").slice(0, 6000) }, origin); }
  return { ok: true, skipped: "자동 수집은 쓰지 않아요 — 종목별로 받아오세요" };   // v13.97 자동 수집 제거
  if (cfg.auto === false) return { ok: true, skipped: "자동 수집이 꺼져 있어요" };
  const max = +(process.env.FOLLOW_DAILY_MAX || 3), dayKey = "sm:follow:" + today; let used = 0; try { used = +(await redisCmd(rc, ["GET", dayKey])) || 0; } catch (e) {}
  const todo = []; for (const s of (cfg.list || []).filter(okSym)) { if (log.tried[s] === today) continue; const why = followDue(await kvGet(rc, "cfg:follow:" + s), today); if (why) todo.push({ s, why }); }
  todo.sort((a, b) => (a.why === b.why ? 0 : a.why === "earnings" ? -1 : 1));
  if (!todo.length) return { ok: true, done: [], note: "오늘 반영할 종목이 없어요" };
  if (used >= max) return { ok: true, done: [], note: "오늘 자동 수집 한도(" + max + "종목)를 다 썼어요 — 내일 이어서 해요", used, max };
  try { used = +(await redisCmd(rc, ["INCR", dayKey])) || used + 1; if (used === 1) await redisCmd(rc, ["EXPIRE", dayKey, String(3 * 86400)]); } catch (e) {}
  return followStep({ s: todo[0].s, why: todo[0].why, step: "data", q: "due", depth: opt.depth || 0, t0: Date.now(), t1: Date.now() }, origin);
}

/* 한 단계가 이보다 오래 소식이 없으면 멈춘 것으로 본다 — 구독 실행기는 함수 시간 한도(5분)가 없어 길게 잡는다 */
const STALE = (sub) => (sub ? 25 * 60e3 : 330000);
export async function followHandler(req, res, viaCron) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false, reason: "POST만" });
  const rc = redisConf(); if (!rc) return res.status(200).json({ ok: false, reason: "NO_REDIS" });
  const sub = await useQueue(rc);
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } } b = b || {};
  /* v14.20 실적 발표문 원문 — 저장(깃허브 수집 · 붙여넣기) · 조회 · 삭제. 원문은 cfg:followpr:<종목>, 목록은 cfg:followprx 한 키 */
  const prSave = async (sym, o) => { let text = String(o.text || ""); if (/<(p|div|table|td)\b/i.test(text)) text = prHtmlToText(text); text = prTrim(text); if (text.length < 300) return { ok: false, msg: "원문이 너무 짧아요(" + text.length + "자) — 발표문 본문 전체를 붙여 주세요" };
    const rec = { at: Date.now(), date: /^\d{4}-\d{2}-\d{2}$/.test(String(o.date || "")) ? o.date : kstDay(), acc: String(o.acc || "").slice(0, 30), url: /^https?:\/\//.test(String(o.url || "")) ? String(o.url).slice(0, 300) : "", title: String(o.title || "").slice(0, 160), via: o.via, text };
    await kvPut(rc, "cfg:followpr:" + sym, rec); const x = (await kvGet(rc, "cfg:followprx")) || {}; x[sym] = { at: rec.at, date: rec.date, acc: rec.acc, url: rec.url, title: rec.title, via: rec.via, len: text.length }; await kvPut(rc, "cfg:followprx", x); return { ok: true, pr: x[sym] }; };
  if (viaCron && b.prlist) { const cfg = (await kvGet(rc, "cfg:follow")) || {}; return res.status(200).json({ ok: true, list: (cfg.list || []).filter(okSym).filter((s) => !/\.(KS|KQ)$|^\d/.test(s)), have: (await kvGet(rc, "cfg:followprx")) || {} }); }
  if (viaCron && b.prput) { const s = String(b.prput.sym || "").toUpperCase(); if (!okSym(s)) return res.status(200).json({ ok: false, reason: "BAD_SYM" }); return res.status(200).json(await prSave(s, Object.assign({}, b.prput, { via: "sec" }))); }
  if (!viaCron && b.prsave) { const s = String(b.prsave).toUpperCase(); if (!okSym(s)) return res.status(200).json({ ok: false, reason: "BAD_SYM" }); return res.status(200).json(await prSave(s, { text: b.text, url: b.url, date: b.date, title: "직접 붙여넣은 발표문", via: "paste" })); }
  if (!viaCron && b.prget) { const s = String(b.prget).toUpperCase(); const r = okSym(s) ? await kvGet(rc, "cfg:followpr:" + s) : null; return res.status(200).json({ ok: !!r, pr: r }); }
  if (!viaCron && b.prdel) { const s = String(b.prdel).toUpperCase(); if (!okSym(s)) return res.status(200).json({ ok: false, reason: "BAD_SYM" }); await kvPut(rc, "cfg:followpr:" + s, null); const x = (await kvGet(rc, "cfg:followprx")) || {}; delete x[s]; await kvPut(rc, "cfg:followprx", x); return res.status(200).json({ ok: true }); }
  if (b.status) {   // 화면이 물어보는 상태: 기록 · 진행 중 · 오늘 쓴 횟수 · 오늘 반영할 종목 · 다음 예정
    const cfg = (await kvGet(rc, "cfg:follow")) || {}, log = (await kvGet(rc, "cfg:followlog")) || {}, today = kstDay(); let used = 0; try { used = +(await redisCmd(rc, ["GET", "sm:follow:" + today])) || 0; } catch (e) {}
    const due = [], plan = [], miss = [];
    for (const s of (cfg.list || []).filter(okSym)) { const d = await kvGet(rc, "cfg:follow:" + s), why = followDue(d, today), nx = followNext(d); if (why) due.push({ s, why, tried: (log.tried || {})[s] === today }); else if (nx && nx.day >= today) plan.push({ s, day: nx.day, est: nx.est }); if (!d || !d.quarter) miss.push({ s, why: "first", tried: (log.tried || {})[s] === today }); }
    plan.sort((a, b2) => (a.day < b2.day ? -1 : 1));
    /* 단계가 함수 시간 한도(300초)에 걸려 죽으면 기록 없이 멈춘다 — 여기서 알아채고 실패로 남긴다 */
    const lim = log.running && log.running.wait === 2 ? 30 * 3600e3 : STALE(sub);
    if (log.running && Date.now() - log.running.at >= lim) { log.runs = log.runs || []; log.runs.unshift({ at: Date.now(), s: log.running.s, why: log.running.why, ok: false, msg: (log.running.label || "") + " 단계가 끝나지 않고 멈췄어요(" + Math.round(lim / 60000) + "분 넘김) — 다시 누르면 조사 노트부터 이어서 해요", tok: 0, web: 0 }); log.runs = log.runs.slice(0, 30); log.running = null; await kvPut(rc, "cfg:followlog", log); }
    const running = log.running || null;
    return res.status(200).json({ ok: true, auto: cfg.auto !== false, used, max: +(process.env.FOLLOW_DAILY_MAX || 3), due, miss, plan: plan.slice(0, 5), running, runs: (log.runs || []).slice(0, 12), pr: (await kvGet(rc, "cfg:followprx")) || {}, month: log.month && log.month.ym === kstDay().slice(0, 7) ? log.month : null, cost: +(process.env.FOLLOW_COST_USD || 2.2), budget: +(process.env.FOLLOW_BUDGET_USD || 100), last: log.last || null, key: await aiReady(rc), sub: sub ? 1 : 0, chain: !!process.env.CRON_SECRET, model: "opus" });
  }
  const origin = (req.headers["x-forwarded-proto"] || "https") + "://" + req.headers.host;
  /* v13.97 직접 물어보기 ① 프롬프트 만들기: 앱이 계산한 숫자(가격 통계 · 네이버 재무표 · 지난 분기 계산표) + 화면이 보낸 앱 분석 자료를 넣어 돌려준다. Claude를 부르지 않는다 */
  if (b.prep && okSym(String(b.prep).toUpperCase())) {
    const sym = String(b.prep).toUpperCase(), prev = await kvGet(rc, "cfg:follow:" + sym), note = (await kvGet(rc, "cfg:follownote:" + sym)) || {};
    if (!note.naver) { try { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 12000); const fr = await fetch(origin + "/api/fund?symbol=" + encodeURIComponent(sym), { signal: ac.signal }).catch(() => null); clearTimeout(tm); if (fr && fr.ok) note.naver = naverText(await fr.json().catch(() => null)); } catch (e) {} }
    const F = await factsOf(rc, sym, { naver: note.naver || "" });   // 지난 분기 재무표는 넣지 않는다 — 새 분기를 다시 옮겨 적게
    const kpi = prev && prev.kpi && prev.kpi.length ? "지난 분기 " + (prev.quarter || "") + " · 지난 판정 " + ((prev.verdict && prev.verdict.label) || "") + "\n" + prev.kpi.map((k) => "- " + k.n + " | 지난 최근값 " + k.cur + " | 경고선 " + k.warn).join("\n") : "";
    const prM = await kvGet(rc, "cfg:followpr:" + sym), prMok = prM && prM.text && Date.now() - Date.parse(prM.date + "T00:00:00Z") < 100 * 86400e3;
    return res.status(200).json({ ok: true, prompt: followManualPrompt(sym, F.text, String(b.ctx || "").slice(0, 6000), dataUrls(sym), kpi, String(b.extra || "").slice(0, 2000)) + (prMok ? "\n\n[발표문 원문 — 회사가 " + prM.date + "에 낸 실적 발표문. 1순위 근거. 이보다 새 분기 실적이 나왔다면 참고만 한다]\n" + String(prM.text).slice(0, 30000) : ""), hasPx: !!F.px, pr: prMok ? prM.date : null });
  }
  /* ② 답 저장: 붙여넣은 JSON을 다듬고, 분기 재무표(finq)가 있으면 코드로 계산해 합친다 */
  if (b.save && okSym(String(b.save).toUpperCase())) {
    const sym = String(b.save).toUpperCase(), prev = await kvGet(rc, "cfg:follow:" + sym), raw = b.data && typeof b.data === "object" ? b.data : null;
    const finq = raw && (raw.finq || (raw.fin && Array.isArray(raw.fin.q) ? raw.fin : null)); if (raw && raw.fin && Array.isArray(raw.fin.q)) raw.fin = null;
    const data = clean(raw, sym, prev, "paste"); if (!data) return res.status(200).json({ ok: false, msg: "필수 항목(quarter · kpi)이 없어 저장하지 않았어요" });
    delete data.finq; data.auto = 0; { const x = cleanExtra(raw.x && typeof raw.x === "object" ? raw.x : raw); if (x) data.x = x; else if (prev && prev.x && prev.quarter === data.quarter) data.x = prev.x; }
    const note = { fin: finq || null, naver: "" }, F = await factsOf(rc, sym, note); mergeFacts(data, F, note);
    data.deep = (data.story && data.story.length) || (data.tables && data.tables.length) ? 1 : 0;
    await kvPut(rc, "cfg:follow:" + sym, data);
    return res.status(200).json({ ok: true, data, calc: F.ok ? F.q.length : 0, warn: F.warn || [] });
  }
  let waitUntil = null; try { const m = await import("@vercel/functions"); waitUntil = m && m.waitUntil; } catch (e) { waitUntil = null; }
  const go = async (p) => { if (typeof waitUntil === "function" && !sub) { waitUntil(p().catch(() => null)); return res.status(200).json({ ok: true, started: true }); } return res.status(200).json(await p()); };
  /* 다음 단계로 넘어온 호출 — 서버끼리만(CRON_SECRET) */
  if (viaCron && b.step && okSym(b.step.s) && STEPS[b.step.step]) { const st = Object.assign({}, b.step, { t1: Date.now() }); return go(() => followStep(st, origin)); }
  /* v14.12 빈칸만 다시 찾기 — 저장된 리포트의 "미확인" 칸만 채운다(전체를 다시 받지 않는다) */
  if (b.fill) { const fs = String(b.fill).toUpperCase(); if (!okSym(fs)) return res.status(200).json({ ok: false, reason: "BAD_SYM" });
    if (!(await aiReady(rc))) return res.status(200).json(NO_AI);
    const lg = (await kvGet(rc, "cfg:followlog")) || {}; if (lg.running && lg.running.wait !== 2 && Date.now() - lg.running.at < STALE(sub)) return res.status(200).json({ ok: true, busy: true, running: lg.running });
    return go(() => followStep({ s: fs, why: "manual", step: "fill", q: null, t0: Date.now(), t1: Date.now(), msg: "빈칸만 다시 찾기" }, origin)); }
  /* v14.32 계산만 다시 — 저장해 둔 재무표 · 가격으로 앱 계산(점검 · 주가 분해 · 그림)만 새 기준으로 다시 한다. AI 호출 없음(무료) */
  if (b.recalc) { const cs = String(b.recalc).toUpperCase(); if (!okSym(cs)) return res.status(200).json({ ok: false, reason: "BAD_SYM" });
    const nt = await kvGet(rc, "cfg:follownote:" + cs), cur = await kvGet(rc, "cfg:follow:" + cs);
    if (!cur || !nt || !nt.fin) return res.status(200).json({ ok: false, msg: "저장해 둔 재무표가 없어요 — '최신 자료로 갱신'으로 다시 받아 주세요" });
    const F = await factsOf(rc, cs, nt); mergeFacts(cur, F, nt); await kvPut(rc, "cfg:follow:" + cs, cur); return res.status(200).json({ ok: true, done: true, calcV: CALC_V, viz: !!cur.viz }); }
  /* v14.30 그림 · 심화 자료만 다시 만들기 — 저장해 둔 조사 노트와 재무표로 그림 계산을 다시 하고(무료), 심화 자료 단계만 돌린다 */
  if (b.more) { const ms = String(b.more).toUpperCase(); if (!okSym(ms)) return res.status(200).json({ ok: false, reason: "BAD_SYM" });
    if (!(await aiReady(rc))) return res.status(200).json(NO_AI);
    const lg = (await kvGet(rc, "cfg:followlog")) || {}; if (lg.running && lg.running.wait !== 2 && Date.now() - lg.running.at < STALE(sub)) return res.status(200).json({ ok: true, busy: true, running: lg.running });
    const nt = await kvGet(rc, "cfg:follownote:" + ms), cur = await kvGet(rc, "cfg:follow:" + ms);
    if (!cur || !nt || !nt.text) return res.status(200).json({ ok: false, msg: "저장해 둔 조사 노트가 없어요 — '최신 자료로 갱신'으로 다시 받아 주세요" });
    const F = await factsOf(rc, ms, nt); mergeFacts(cur, F, nt); await kvPut(rc, "cfg:follow:" + ms, cur);
    return go(() => followStep({ s: ms, why: "manual", step: "extra", q: null, t0: Date.now(), t1: Date.now(), msg: "그림 · 심화 자료 다시 만들기" + (cur.viz ? " · 그림 계산 완료" : " · 재무표가 없어 그림은 못 그림") }, origin)); }
  const only = b.run && b.run !== "due" ? String(b.run).toUpperCase() : null;
  if (!b.run || b.run === "due") return res.status(200).json({ ok: true, skipped: "자동 수집은 쓰지 않아요" });
  if (!(await aiReady(rc))) return res.status(200).json(NO_AI);
  if (!process.env.CRON_SECRET) return res.status(200).json({ ok: false, reason: "NO_CHAIN", msg: "Vercel 환경변수에 CRON_SECRET이 없어 단계를 이어 갈 수 없어요" });
  const log0 = (await kvGet(rc, "cfg:followlog")) || {};
  if (log0.running && log0.running.wait !== 2 && Date.now() - log0.running.at < STALE(sub)) return res.status(200).json({ ok: true, busy: true, running: log0.running });
  const depth = viaCron ? Math.max(0, Math.min(9, +b.depth || 0)) : 0;
  return go(() => followStart({ only, depth, fresh: b.fresh, ctx: b.ctx }, origin));
}
