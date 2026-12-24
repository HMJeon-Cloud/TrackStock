// /api/cron-snapshot — 매일 자동 실행 (vercel.json: 한국 07시대 · 09시대 전체, 18시대 국내, 그 밖의 시각은 빠진 것이 없는지 살피기)
//
// 저장소는 Upstash Redis 하나만 쓴다 (v5.5부터 Vercel Blob 제거).
//   Blob은 무료 쓰기 한도가 월 2,000회뿐이라 한 번 넘기면 저장소 전체가 정지됐다.
//   Redis는 월 50만 명령·256MB·요청 10MB라 이 앱 규모(하루 약 30명령, 약 50MB)에 여유가 크다.
//
//   ① 과거 전체(sm:chart:SYM) : 종목을 며칠에 걸쳐 순환 갱신 → 실행당 40개
//   ② 최근 구간(sm:recent)    : 전 종목의 최근 90일을 한 값에 → 실행당 1개
//   ③ 목록(sm:manifest)       : 실행당 1개
//   값은 전부 gzip+base64. 읽기는 /api/snap 이 풀어서 주고 CDN이 캐시한다.
//
// 클라이언트가 ①+②를 합쳐 쓰므로 ①이 며칠 지나도 화면 데이터는 항상 최신이다. 실행당 명령 ≈ 43회, 하루 2회 → 월 약 2,600회.
import { loadTickerPairs } from "./_tickers.js";
import { reqIsOwner } from "./_owner.js";
import { redisConf, redisCmd, setJsonGz, getJsonGzText, KEY, kst } from "./_redis.js";
import { collectUniverse } from "./_universe.js";   // v12.9 S&P 500 · 코스피 200 요약
import { collectAll } from "./_disc.js";
import { tickNow } from "./_auto.js";   // v18.02 수집이 끝나면 매일 자동 작업에 시작 신호를 보낸다

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const CONCURRENCY = 6;
const RECENT_CONCURRENCY = 10;   // v9.3: 코인 76개 추가로 종목이 ~310개 → 최근 구간은 10개씩 동시에
const TIME_BUDGET_MS = 52000;     // 기존 작업(최근 구간·과거·공시)은 그대로 52초 안에
const UNIVERSE_BUDGET_MS = 270000; // v12.9 함수 제한 300초 — 유니버스(S&P 500 · 코스피 200)는 그 뒤 남는 시간에 (저장 여유 포함)
const RECENT_BUDGET_MS = 38000;   // ① 최근 구간(가장 중요)에 먼저 쓰는 시간
const FETCH_TIMEOUT_MS = 8000;    // 야후 한 건이 멈춰 있어도 8초면 포기
const HIST_YEARS = 30;             // v13.31 과거 전체 파일에 담는 기간(년)
const HISTORY_PER_RUN = 20;       // 남은 시간에 과거 전체를 받을 종목 수 (하루 2회 → 약 6일이면 전 종목 한 바퀴)
const RECENT_DAYS = 400;      // recent.json이 담는 최근 일수 (v8.9: 90→400 — 200일선·52주 신고/신저가를 자체 데이터로 계산하고, 1년치로 오류를 검증)
const RETRY_BAD = 1;              // 검증에 걸린 종목은 한 번 더 받아 본다

/* 받은 일봉이 믿을 만한지 — 1년치로 검증 (v8.9)
   frozen: 최근 5개 종가가 완전히 같음(거래 정지·멈춘 시세) / spike: 마지막 3일 중 하루가 40%(코인 60%) 넘게 움직였는데 다음 날 되돌아옴(액면분할·오류)
   scale: 마지막 종가가 최근 1년 중앙값의 1/4 미만 또는 4배 초과(단위 오류) / gap: 마지막 날짜가 7일 넘게 오래됨(상장폐지·심볼 변경) */
function validateSeries(sym, s) {
  const c = s.c, t = s.t, n = c.length, flags = [];
  if (n < 30) return ["short"];
  const coin = /-USD$/.test(sym), lim = coin ? 0.6 : 0.4;
  if (!coin && n >= 5 && c.slice(-5).every((x) => x === c[n - 1])) flags.push("frozen");
  for (let i = Math.max(1, n - 3); i < n; i++) {
    const r = c[i] / c[i - 1] - 1;
    if (Math.abs(r) > lim) { const back = i + 1 < n ? c[i + 1] / c[i] - 1 : 0; flags.push(Math.sign(back) === -Math.sign(r) && Math.abs(back) > lim / 2 ? "spike" : "jump"); }
  }
  const sorted = c.slice(-250).slice().sort((x, y) => x - y), med = sorted[Math.floor(sorted.length / 2)];
  if (med > 0 && (c[n - 1] < med / 4 || c[n - 1] > med * 4)) flags.push("scale");
  if (Date.now() / 1000 - t[n - 1] > 7 * 86400) flags.push("gap");
  return flags;
}

async function loadSymbols(origin) {
  const { pairs, source } = await loadTickerPairs(origin);
  const alias = {}; pairs.forEach((p) => { if (/-USD$/.test(p[0])) alias[p[0]] = p[2] || ""; });
  return { list: Array.from(new Set(pairs.map((p) => p[0]))), source, alias, pairs };
}

/* Yahoo 일봉. range=max 는 interval을 무시하고 월봉을 주므로 날짜 범위로 요청한다. */
const yahooStats = { ok: 0, http: {}, timeout: 0, error: 0 };
async function fetchT(url, opt) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  try { return await fetch(url, { ...opt, signal: ac.signal }); }
  finally { clearTimeout(t); }
}
async function fetchYahoo(symbol, days) {
  const now = Math.floor(Date.now() / 1000);
  const p1 = Math.floor(now - days * 86400);
  const path =
    "/v8/finance/chart/" + encodeURIComponent(symbol) +
    "?period1=" + p1 + "&period2=" + now + "&interval=1d&events=div%2Csplit";
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    try {
      const r = await fetchT("https://" + host + path, { headers: { "User-Agent": UA, Accept: "application/json" } });
      if (!r.ok) { yahooStats.http[r.status] = (yahooStats.http[r.status] || 0) + 1; continue; }
      const j = await r.json();
      const res = j && j.chart && j.chart.result && j.chart.result[0];
      if (!res || !res.timestamp || !res.timestamp.length) continue;
      const gran = res.meta && res.meta.dataGranularity;
      if (gran && gran !== "1d") continue;
      const span = (res.timestamp[res.timestamp.length - 1] - res.timestamp[0]) / 86400;
      if (span > 365 * 3 && res.timestamp.length < span / 3) continue;
      yahooStats.ok++;
      return res;
    } catch (e) { if (e && e.name === "AbortError") yahooStats.timeout++; else yahooStats.error++; }
  }
  return null;
}

/* v12.27 최근 5일만 range 방식으로 — 기간(period1/2) 방식 응답이 마지막 거래일 봉을 빈 값(null)으로 주는 종목을 메우는 데 쓴다 */
async function fetchYahoo5d(symbol) {
  const path = "/v8/finance/chart/" + encodeURIComponent(symbol) + "?range=5d&interval=1d";
  for (const host of ["query2.finance.yahoo.com", "query1.finance.yahoo.com"]) {
    try {
      const r = await fetchT("https://" + host + path, { headers: { "User-Agent": UA, Accept: "application/json" } });
      if (!r.ok) continue;
      const j = await r.json(), res = j && j.chart && j.chart.result && j.chart.result[0];
      if (res && res.timestamp && res.timestamp.length) return res;
    } catch (e) { /* 다음 호스트 */ }
  }
  return null;
}
/* 그 시장 현지 날짜 (미국 -5h · 국내 +9h · 코인 UTC) */
function localDate(sym, t) { const off = /\.K[SQ]$|^\^KS|^\^KQ|^\^N225$/.test(sym) ? 9 : /^\^HSI$/.test(sym) ? 8 : /-USD$/.test(sym) ? 0 : -5; return new Date((t + off * 3600) * 1000).toISOString().slice(0, 10); }
function mktOf(sym) { return /-USD$/.test(sym) ? "coin" : /=X$|=F$/.test(sym) ? "fx" : /\.K[SQ]$|^\^KS|^\^KQ/.test(sym) ? "kr" : /^\^(N225|HSI|STOXX50E|FTSE|GDAXI|SSEC)$|^DX-Y/.test(sym) ? "other" : "us"; }   // 해외 지수·달러지수는 거래 시간이 달라 미국 기준일과 비교하지 않는다
/* v12.29 장중엔 '어제 종가'가 기간·5일 응답 모두에서 빠지는 지수가 있다(10/22 코스피·코스닥). range=1d 응답의 chartPreviousClose = 직전 거래일 종가 */
async function fetchPrevClose(symbol) {
  for (const host of ["query2.finance.yahoo.com", "query1.finance.yahoo.com"]) {
    try {
      const r = await fetchT("https://" + host + "/v8/finance/chart/" + encodeURIComponent(symbol) + "?range=1d&interval=1d", { headers: { "User-Agent": UA, Accept: "application/json" } });
      if (!r.ok) continue;
      const j = await r.json(), m = j && j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta;
      if (m && m.chartPreviousClose > 0) return m;
    } catch (e) {}
  }
  return null;
}

/* v18.00 이미 받아 둔 '끝난 거래일'을 잃지 않는다.
   한국 09시 수집은 국내 장이 막 열린 때라 야후가 코스피 · 코스닥 지수의 어제 봉을 빼고 준다 → 07시에 받은 어제 종가가 09시에 그제 값으로 되돌아갔다(12/23 실제 발생).
   새 자료의 마지막 날이 지난 자료보다 앞이면, 지난 자료에만 있는 뒤쪽 날을 그대로 이어 붙인다.
   안전장치: 겹치는 마지막 날의 종가가 1% 안에서 같을 때만(분할 등으로 값의 기준이 바뀌었으면 붙이지 않음) · 최대 5일 */
export function keepTail(sym, cur, prev) {
  if (!prev || !prev.t || !prev.t.length || !cur || !cur.t || !cur.t.length) return 0;
  const n = cur.t.length, last = localDate(sym, cur.t[n - 1]), pd = prev.t.map((x) => localDate(sym, x)), at = pd.lastIndexOf(last);
  if (at < 0 || at === pd.length - 1 || pd.length - 1 - at > 5) return 0;
  if (!(prev.c[at] > 0) || Math.abs(cur.c[n - 1] / prev.c[at] - 1) > 0.01) return 0;
  let k = 0;
  for (let i = at + 1; i < pd.length; i++) {
    if (!(prev.c[i] > 0)) continue;
    ["t", "o", "h", "l", "c", "v"].forEach((f) => { if (cur[f]) cur[f].push(prev[f] ? prev[f][i] : f === "v" ? 0 : prev.c[i]); });
    if (cur.a) cur.a.push(prev.a ? prev.a[i] : prev.c[i]); k++;
  }
  return k;
}

function toSnapshot(symbol, r, maxYears) {
  const q = r.indicators.quote[0];
  const adj = (r.indicators.adjclose && r.indicators.adjclose[0] && r.indicators.adjclose[0].adjclose) || null;
  const cutoff = Math.floor(Date.now() / 1000) - maxYears * 365.25 * 86400;
  const t = [], o = [], h = [], l = [], c = [], a = [], v = [];
  // v9.4: 1 미만 가격은 유효숫자 6자리로 (예전엔 소수 4자리로 잘라 시바이누·페페·봉크 같은 코인이 0이 되는 오류가 있었다)
  const rnd = (x) => { if (!isFinite(x)) return x; return Math.abs(x) >= 1 ? Math.round(x * 10000) / 10000 : Number(x.toPrecision(6)); };
  for (let i = 0; i < r.timestamp.length; i++) {
    const cl = q.close[i];
    if (cl == null || !isFinite(cl) || cl <= 0 || r.timestamp[i] < cutoff) continue;
    t.push(r.timestamp[i]);
    c.push(rnd(cl));
    o.push(rnd(q.open && q.open[i] != null ? q.open[i] : cl));
    h.push(rnd(q.high && q.high[i] != null ? q.high[i] : cl));
    l.push(rnd(q.low && q.low[i] != null ? q.low[i] : cl));
    a.push(rnd(adj && adj[i] != null && isFinite(adj[i]) && adj[i] > 0 ? adj[i] : cl));
    v.push(q.volume && q.volume[i] != null ? q.volume[i] : 0);
  }
  const div = [];
  if (r.events && r.events.dividends) {
    for (const k of Object.keys(r.events.dividends)) {
      const d = r.events.dividends[k];
      if (d && d.amount != null) div.push([d.date || +k, d.amount]);
    }
    div.sort((x, y) => x[0] - y[0]);
  }
  // v9.4: 아직 끝나지 않은 오늘 봉(장중·코인 진행 중인 UTC 하루)은 뺀다 → '종가'만 남긴다
  //   야후 meta.currentTradingPeriod.regular {start,end}: 지금이 end 전이고 마지막 봉이 start 이후면 진행 중인 봉
  let dropped = 0;
  const nowS = Math.floor(Date.now() / 1000), ctp = r.meta && r.meta.currentTradingPeriod && r.meta.currentTradingPeriod.regular;
  const coin = /-USD$/.test(symbol), utc0 = Math.floor(nowS / 86400) * 86400;
  // v9.4.1 코인: 야후는 UTC 자정 직후 '어제' 일봉을 아직 어제 날짜(00:00)로 내주지 않고, 마지막 거래 시각(오늘 00:xx)으로 찍어 보내는 때가 있다.
  //   그걸 '오늘 진행 중인 봉'으로 보고 버리면 어제(=한국 오전 9시 마감) 하루가 통째로 빠져 이틀 전 값이 최신이 된다 (10/7 09:08 실제 발생).
  //   → 어제 봉이 없고 오늘 날짜로 찍힌 봉이 있으면, 그 봉을 어제 종가로 다시 찍는다(자정 직후 몇 분의 가격 차이는 다음 수집 때 확정값으로 교체).
  let restamped = 0;
  const y0 = utc0 - 86400;
  while (t.length > 1) {
    const lt = t[t.length - 1];
    const live = coin ? lt >= utc0 : !!(ctp && ctp.start && ctp.end && nowS < ctp.end && lt >= ctp.start - 3600);
    if (!live) break;
    if (coin && t[t.length - 2] < y0) { t[t.length - 1] = y0; restamped = 1; break; }
    [t, o, h, l, c, a, v].forEach((arr) => arr.pop()); dropped++;
  }
  const meta = {};
  if (dropped) meta.droppedLive = dropped;
  if (restamped) meta.provisional = 1;
  if (r.meta) {
    for (const k of ["currency", "shortName", "longName", "exchangeName", "fullExchangeName",
                     "firstTradeDate", "fiftyTwoWeekHigh", "fiftyTwoWeekLow"]) {
      if (r.meta[k] != null) meta[k] = r.meta[k];
    }
  }
  return { s: symbol, meta, t, o, h, l, c, a, v, div, updated: new Date().toISOString().slice(0, 10) };
}

/* ---------- 데이터 점검 (v9.4) — ?audit=1 : 저장된 과거 전체 + 최근 1년을 여러 방법으로 교차 검증 ----------
   ① 날짜 순서·중복  ② 0·음수·비정상 값  ③ 정밀도(1 미만 가격이 0으로 뭉개졌나)  ④ 하루 급변(되돌림=오류, 지속=분할 미반영 의심, 수정종가로는 매끈하면 정상)
   ⑤ 빈 기간(주식 10일·코인 3일 넘게 비었나)  ⑥ 과거 파일 ↔ 최근 파일 같은 날 종가 비교(1% 넘게 다르면)  ⑦ 야후 52주 고점 ↔ 직접 계산 비교
   ⑧ 마지막 날짜가 오래됐나  ⑨ 과거 길이(1년 미만)  ⑩ 수정종가/종가 비율이 갑자기 튀나(배당·분할 반영 오류)
   결과는 종목별 문제 목록 + 요약. 데이터를 고치지는 않는다(어디가 이상한지 알려 주기만). */
function auditSeries(sym, snap, rec) {
  const out = [], t = snap.t || [], c = snap.c || [], a = snap.a || [], n = c.length, coin = /-USD$/.test(sym), idx = /^\^|=X$|=F$/.test(sym);
  if (n < 2) return [["short", "데이터 " + n + "개"]];
  let unsorted = 0, dup = 0, bad = 0, gaps = 0, maxGap = 0;
  for (let i = 1; i < n; i++) { if (t[i] < t[i - 1]) unsorted++; if (t[i] === t[i - 1]) dup++; const g = (t[i] - t[i - 1]) / 86400; if (g > (coin ? 3 : 10)) { gaps++; if (g > maxGap) maxGap = g; } }
  for (let i = 0; i < n; i++) if (!(c[i] > 0) || !isFinite(c[i])) bad++;
  if (unsorted) out.push(["order", "날짜 순서가 뒤바뀐 곳 " + unsorted]);
  if (dup) out.push(["dup", "같은 날짜 중복 " + dup]);
  if (bad) out.push(["value", "0·음수·비정상 종가 " + bad + "개"]);
  if (gaps) out.push(["gap", "빈 기간 " + gaps + "곳 (최장 " + Math.round(maxGap) + "일)"]);
  // ③ 정밀도: 최근 60개 중 서로 다른 값이 너무 적고 가격이 1 미만이면 반올림으로 뭉개진 것
  const last60 = c.slice(-60), uniq = new Set(last60).size;
  if (c[n - 1] < 1 && uniq < 15) out.push(["precision", "1 미만 가격인데 최근 60일 서로 다른 값이 " + uniq + "개뿐 — 소수점 잘림 의심"]);
  // ④ 급변: 하루 ±40%(코인 ±60%) 넘는 날
  const lim = coin ? 0.6 : idx ? 0.15 : 0.4; let revert = 0, persist = 0, splitOk = 0; const days = [];
  for (let i = 1; i < n; i++) {
    const r = c[i] / c[i - 1] - 1; if (!(Math.abs(r) > lim)) continue;
    const ra = a.length === n && a[i - 1] > 0 ? a[i] / a[i - 1] - 1 : r;
    const nx = i + 1 < n ? c[i + 1] / c[i] - 1 : 0;
    if (Math.abs(ra) <= lim / 2) splitOk++;                                   // 수정종가는 매끈 → 분할이 수정종가에 반영됨(정상)
    else if (Math.sign(nx) === -Math.sign(r) && Math.abs(nx) > lim / 2) { revert++; i++; }  // 다음 날 되돌아옴 → 오류 값 (되돌아온 날은 건너뜀)
    else { persist++; if (days.length < 3) days.push(new Date(t[i] * 1000).toISOString().slice(0, 10) + " " + (r * 100).toFixed(0) + "%"); }
  }
  if (revert) out.push(["spike", "하루 튀었다 되돌아온 날 " + revert + "번 (오류 값 의심)"]);
  if (persist) out.push(["jump", "하루 " + Math.round(lim * 100) + "% 넘게 움직이고 유지된 날 " + persist + "번 (" + days.join(", ") + ") — 실제 급변인지 분할 미반영인지 확인"]);
  if (splitOk) out.push(["split-ok", "분할로 보이는 날 " + splitOk + "번 — 수정종가에 반영돼 정상"]);
  // ⑩ 수정종가 비율 급변
  if (a.length === n) { let jumps = 0; for (let i = 1; i < n; i++) { const p0 = a[i - 1] / c[i - 1], p1 = a[i] / c[i]; if (p0 > 0 && Math.abs(p1 / p0 - 1) > 0.25) jumps++; } if (jumps > 2) out.push(["adj", "수정종가/종가 비율이 25% 넘게 바뀐 날 " + jumps + "번"]); }
  // ⑥ 과거 ↔ 최근 같은 날 비교
  if (rec && rec.t && rec.c) {
    const m = new Map(); for (let i = 0; i < n; i++) m.set(t[i], c[i]);
    let cmp = 0, diff = 0, worst = 0;
    for (let i = 0; i < rec.t.length; i++) { const v = m.get(rec.t[i]); if (v == null) continue; cmp++; const d = Math.abs(rec.c[i] / v - 1); if (d > 0.01) { diff++; if (d > worst) worst = d; } }
    if (cmp >= 20 && diff > 2) out.push(["mismatch", "과거 파일과 최근 파일의 같은 날 종가가 1% 넘게 다른 날 " + diff + "/" + cmp + " (최대 " + (worst * 100).toFixed(0) + "%)"]);
    if (cmp === 0 && rec.t.length && t.length) out.push(["nooverlap", "과거 파일과 최근 파일이 겹치는 날이 없음"]);
  }
  // ⑦ 52주 고점 비교 (최근 파일 기준)
  const src = rec && rec.c && rec.c.length > 200 ? rec : null;
  if (src && src.meta && src.meta.fiftyTwoWeekHigh > 0) { const hi = Math.max(...src.c.slice(-252)); const d = hi / src.meta.fiftyTwoWeekHigh - 1; if (Math.abs(d) > 0.08) out.push(["hi52", "야후 52주 고점 " + src.meta.fiftyTwoWeekHigh + " vs 직접 계산(종가) " + hi + " — " + (d * 100).toFixed(0) + "% 차이"]); }
  // ⑧ ⑨
  const lastT = (rec && rec.t && rec.t.length ? rec.t[rec.t.length - 1] : t[n - 1]), age = (Date.now() / 1000 - lastT) / 86400;
  if (age > (coin ? 2 : 5)) out.push(["stale", "마지막 데이터가 " + Math.round(age) + "일 전"]);
  const yrs = (t[n - 1] - t[0]) / (365.25 * 86400); if (yrs < 1) out.push(["short", "과거 데이터 " + yrs.toFixed(1) + "년치"]);
  return out;
}
async function runAudit(redis, res) {
  const t0 = Date.now(); let recent = null, manifest = null;
  try { const x = await getJsonGzText(redis, KEY.recent); if (x) recent = JSON.parse(x); } catch (e) {}
  try { const x = await getJsonGzText(redis, KEY.manifest); if (x) manifest = JSON.parse(x); } catch (e) {}
  const syms = Object.keys((manifest && manifest.symbols) || (recent && recent.symbols) || {});
  const report = {}, count = {}; let checked = 0, missingHist = [];
  for (let i = 0; i < syms.length; i += 12) {
    if (Date.now() - t0 > 50000) break;
    await Promise.all(syms.slice(i, i + 12).map(async (sym) => {
      let snap = null; try { const x = await getJsonGzText(redis, KEY.chart(sym)); if (x) snap = JSON.parse(x); } catch (e) {}
      const rec = recent && recent.symbols && recent.symbols[sym];
      if (!snap) { missingHist.push(sym); if (!rec) return; snap = rec; }
      const iss = auditSeries(sym, snap, rec !== snap ? rec : null); checked++;
      const real = iss.filter((x) => x[0] !== "split-ok");
      if (iss.length) report[sym] = iss.map((x) => x[0] + ": " + x[1]);
      real.forEach((x) => { count[x[0]] = (count[x[0]] || 0) + 1; });
    }));
  }
  const serious = Object.keys(report).filter((s) => report[s].some((x) => /^(value|order|dup|spike|precision|mismatch|stale|adj)/.test(x)));
  return res.status(200).json({ at: kst(), checked, total: syms.length, elapsedMs: Date.now() - t0, summary: count, serious, missingHistory: missingHist.slice(0, 50), recentFlags: (recent && recent.flags) || {}, report,
    guide: "serious = 바로 확인할 종목. jump(유지된 급변)는 실제 사건(실적·상장폐지·액면분할 미반영)일 수 있어 차트로 확인. split-ok는 정상. 고치려면 해당 종목의 과거 파일을 다시 받으세요(같은 주소에 &force=1)." });
}

/* v18.02 Vercel 크론은 하루 한 번짜리를 시각대마다 하나씩 둔다(무료 요금제: 정한 '시각대 안' 어느 때에 돈다).
   07시대 · 09시대 = 전체 수집, 18시대 = 국내 종가 수집, 나머지 = 살피기만. 앞 시각의 수집이 빠졌으면 살피는 시각에 대신 받는다.
   어느 시각이든 마지막에 tickNow()가 '돌아야 하는데 안 돈 자동 작업'을 찾아 GitHub에 시작 신호를 보낸다 — GitHub 예약은 몇 시간씩 늦어 믿을 수 없다(api/_tick.js) */
const CRON_ALL = [22, 0], CRON_KR = [9], CRON_BACK = { 23: [22, "all"], 1: [0, "all"], 10: [9, "kr"] };   // UTC 시
export default async function handler(req, res) {
  if (!/vercel-cron/i.test(String(req.headers["user-agent"] || ""))) return collect(req, res);
  if (process.env.CRON_SECRET && String(req.headers.authorization || "") !== "Bearer " + process.env.CRON_SECRET) return res.status(401).json({ error: "unauthorized" });
  const h = new Date().getUTCHours(), rc = redisConf(); let mode = CRON_ALL.includes(h) ? "all" : CRON_KR.includes(h) ? "kr" : "", why = "";
  if (!mode && CRON_BACK[h] && rc) { try { const l = JSON.parse((await redisCmd(rc, ["GET", "sm:cronlog"])) || "null"), from = new Date(); from.setUTCHours(CRON_BACK[h][0], 0, 0, 0); if (from > new Date()) from.setUTCDate(from.getUTCDate() - 1); if (!l || !(Date.parse(l.at) >= from.getTime())) { mode = CRON_BACK[h][1]; why = "앞 시각 수집이 빠져 대신 받음"; } } catch (e) {} }
  const out = { code: 200, body: { ok: true, mode: mode || "watch", why } };
  if (mode) { const cap = { setHeader() { return cap; }, status(c) { out.code = c; return cap; }, json(b) { out.body = Object.assign({ mode, why }, b); return cap; } }; try { await collect({ headers: req.headers, method: req.method, query: mode === "kr" ? { universe: "kr", disc: "0" } : {} }, cap); } catch (e) { out.code = 500; out.body = { error: String(e.message).slice(0, 200) }; } }
  try { out.body.tick = rc ? await tickNow(rc, "cron") : { error: "NO_REDIS" }; } catch (e) { out.body.tick = { error: String(e.message).slice(0, 160) }; }
  res.setHeader("Cache-Control", "no-store"); return res.status(out.code).json(out.body);
}
async function collect(req, res) {
  const started = Date.now();
  yahooStats.ok = 0; yahooStats.http = {}; yahooStats.timeout = 0; yahooStats.error = 0;   // v12.91 실행마다 0부터 — 전엔 서버가 살아 있는 동안 앞 실행 횟수가 계속 더해졌음
  const uniOnly = (req.query.universe === "us" || req.query.universe === "kr") && req.query.only === "1";   // v12.9 유니버스만 지금 받기 — 운영자 토큰으로도 가능
  const ownerRun = req.query.run === "1" && reqIsOwner(req);   // v12.15 앱 운영자 화면 '아침 수집 지금 실행' — 크론과 같은 전체 수집(운영자 토큰)
  const ownerOk = (req.query.audit === "1" || uniOnly || ownerRun) && reqIsOwner(req);   // 데이터 점검·유니버스·전체 수집은 운영자 토큰으로도 실행 가능
  if (process.env.CRON_SECRET && !ownerOk) {
    const auth = req.headers.authorization || "";
    const key = req.query.key || "";
    if (auth !== "Bearer " + process.env.CRON_SECRET && key !== process.env.CRON_SECRET) {
      return res.status(401).json({ error: "unauthorized" });
    }
  }
  if (uniOnly) {   // v12.9 전체 수집 없이 유니버스 요약만 (앱 운영자 화면 '지금 받기' 버튼)
    res.setHeader("Cache-Control", "no-store");
    const rc0 = redisConf(); if (!rc0) return res.status(500).json({ error: "Redis 미연결" });
    try { const u = await collectUniverse(rc0, req.query.universe, 270000); return res.status(200).json({ ok: true, universe: u, at: kst(new Date().toISOString()), elapsedMs: Date.now() - started }); }
    catch (e) { return res.status(200).json({ ok: false, universe: { ok: false, error: String(e.message).slice(0, 200) } }); }
  }
  if (req.query.audit === "1") { const rc = redisConf(); if (!rc) return res.status(500).json({ error: "Redis 없음" }); return runAudit(rc, res); }

  const proto = req.headers["x-forwarded-proto"] || "https";
  const origin = proto + "://" + req.headers.host;
  const today = new Date().toISOString().slice(0, 10);
  const force = req.query.force === "1";
  const redis = redisConf();
  if (!redis) {
    return res.status(500).json({ error: "Redis가 연결되지 않았습니다 (KV_REST_API_URL / KV_REST_API_TOKEN 필요)." });
  }

  // 종목 목록이 이상하면(로그인 페이지 등) 데이터를 하나도 건드리지 않고 멈추고, 이유를 실행 기록에 남긴다
  let symbols, symSource, coinAlias = {}, tickPairs = [];
  try {
    const r = await loadSymbols(origin);
    symbols = r.list; symSource = r.source; coinAlias = r.alias || {}; tickPairs = r.pairs || [];
  } catch (e) {
    const log = { at: new Date().toISOString(), elapsedMs: Date.now() - started, symbols: 0, recentOk: 0, kept: 0,
      recentSaved: { ok: false, error: "종목 목록을 읽지 못해 이번 실행은 건너뜀 — 지난 데이터 유지" }, symbolsError: String(e.message).slice(0, 300) };
    try { await redisCmd(redis, ["SET", "sm:cronlog", JSON.stringify(log), "EX", String(14 * 86400)]); } catch (x) {}
    return res.status(500).json({ error: "심볼 목록을 읽지 못했습니다: " + e.message });
  }

  let manifest = null;
  try { const t = await getJsonGzText(redis, KEY.manifest); if (t) manifest = JSON.parse(t); } catch (e) { /* 처음이면 새로 만든다 */ }
  const entries = (manifest && manifest.symbols) || {};

  let writes = 0;
  const done = [], failed = [];

  /* ① 최근 구간 — 가장 중요하므로 먼저. 이번에 못 받은 종목은 지난 값을 그대로 둔다 */
  let prevRecent = null;
  try { const t = await getJsonGzText(redis, KEY.recent); if (t) prevRecent = JSON.parse(t); } catch (e) { /* 없으면 새로 */ }
  const recent = { generated: new Date().toISOString(), days: RECENT_DAYS, symbols: {}, flags: {} };
  let recentOk = 0, flagged = 0, tailKept = 0;
  // 오래 못 받은 종목부터 (시간이 모자라 끝까지 못 가도 매번 같은 종목만 빠지지 않게)
  // v9.4.1: UTC 0~2시(한국 9~11시) 수집은 코인 일봉이 막 마감된 때라 코인부터 받는다 (시간이 모자라도 코인은 빠지지 않게)
  const coinFirst = new Date().getUTCHours() < 3;
  const order = symbols.slice().sort((x, y) => {
    if (coinFirst) { const cx = /-USD$/.test(x) ? 0 : 1, cy = /-USD$/.test(y) ? 0 : 1; if (cx !== cy) return cx - cy; }
    const a = (entries[x] && entries[x].recentAt) || "", b = (entries[y] && entries[y].recentAt) || ""; return a < b ? -1 : a > b ? 1 : 0; });
  for (let i = 0; i < order.length; i += RECENT_CONCURRENCY) {
    if (Date.now() - started > RECENT_BUDGET_MS) break;
    await Promise.all(order.slice(i, i + RECENT_CONCURRENCY).map(async (sym) => {
      try {
        let s = null, flags = [];
        for (let attempt = 0; attempt <= RETRY_BAD; attempt++) {
          const r = await fetchYahoo(sym, RECENT_DAYS);
          if (!r) continue;
          const cand = toSnapshot(sym, r, 2);
          if (!cand.t.length) continue;
          flags = validateSeries(sym, cand);
          s = cand;
          if (!flags.some((f) => f === "spike" || f === "scale" || f === "frozen")) break;   // 의심스러우면 한 번 더
        }
        if (!s) return;
        const prev = prevRecent && prevRecent.symbols && prevRecent.symbols[sym];
        const bad = flags.filter((f) => f === "spike" || f === "scale" || f === "frozen");
        if (bad.length && prev && prev.c && prev.c.length) {   // 검증 실패 → 지난 값을 유지하고 표시만
          recent.symbols[sym] = prev; recent.flags[sym] = bad.join(",") + "(이전 값 유지)"; flagged++; return;
        }
        // 코인: 받은 데이터의 이름이 우리가 적어 둔 영어 이름과 하나도 안 겹치면(심볼이 다른 코인으로 바뀐 경우) 쓰지 않는다
        if (coinAlias[sym] && s.meta) {
          const nm = String((s.meta.longName || "") + " " + (s.meta.shortName || "")).toLowerCase(), words = coinAlias[sym].toLowerCase().split(/\s+/).filter((w) => w.length >= 3 && /[a-z]/.test(w));
          const nw = nm.split(/[^a-z0-9.]+/).filter(Boolean);
          if (nm.trim() && words.length && !words.some((w) => nw.some((x) => x === w || (w.length >= 4 && x.indexOf(w) === 0)))) { recent.flags[sym] = "name(" + nm.trim().slice(0, 30) + ")"; flagged++; return; }
        }
        if (flags.length) recent.flags[sym] = flags.join(",");
        // 배당·분할이 없어 수정종가가 종가와 같으면 a는 빼서 크기를 줄인다 (화면에서 c로 채움)
        if (s.a && s.a.every((x, k) => x === s.c[k])) s.a = undefined;
        // 이전 스냅샷과 같은 날짜의 종가가 1% 넘게 다르면(수정 데이터) 표시
        if (prev && prev.t && prev.t.length) { const lt = prev.t[prev.t.length - 1], j = s.t.indexOf(lt); if (j >= 0 && Math.abs(s.c[j] / prev.c[prev.c.length - 1] - 1) > 0.01) recent.flags[sym] = (recent.flags[sym] ? recent.flags[sym] + "," : "") + "revised"; }
        recent.symbols[sym] = { t: s.t, o: s.o, h: s.h, l: s.l, c: s.c, v: s.v, div: s.div, meta: s.meta };
        if (s.a) recent.symbols[sym].a = s.a;
        if (keepTail(sym, recent.symbols[sym], prev)) { tailKept++; recent.flags[sym] = (recent.flags[sym] ? recent.flags[sym] + "," : "") + "tail"; }
        entries[sym] = { ...(entries[sym] || {}), recentAt: new Date().toISOString() };
        recentOk++;
      } catch (e) { /* 건너뛴다 */ }
    }));
  }
  let kept = 0; const keptSyms = [];
  if (prevRecent && prevRecent.symbols) {
    for (const sym of symbols) {
      if (!recent.symbols[sym] && prevRecent.symbols[sym]) { recent.symbols[sym] = prevRecent.symbols[sym]; kept++; keptSyms.push(sym); }
    }
  }
  /* v12.27 뒤처진 종목 메우기 + 점검.
     야후 기간(period1/2) 응답은 막 끝난 거래일 봉을 한동안 빈 값으로 주는 종목이 있다(10/22 미국 142개가 하루 늦게 저장됨).
     → 시장별로 가장 늦은 날짜(=마지막 거래일)를 구하고, 그보다 늦은 종목은 최근 5일(range) 방식으로 다시 받아 빈 날만 이어 붙인다.
        그래도 비면, 장이 끝난 상태일 때만 야후 meta의 정규장 종가(regularMarketPrice)로 그날 봉을 만든다(장중 값은 절대 안 씀). */
  const lastD = (x) => { const v = recent.symbols[x]; return v && v.t && v.t.length ? localDate(x, v.t[v.t.length - 1]) : null; };
  const bench = { us: null, kr: null };
  for (const x of Object.keys(recent.symbols)) { const m = mktOf(x), d = lastD(x); if ((m === "us" || m === "kr") && d && (!bench[m] || d > bench[m])) bench[m] = d; }
  let repaired = 0;
  const refPrev = {};   // 기준일 바로 전 거래일 (기준일까지 받은 종목에서)
  for (const x of Object.keys(recent.symbols)) { const m = mktOf(x), v = recent.symbols[x]; if (refPrev[m] || !(m === "us" || m === "kr") || !v.t || v.t.length < 2 || lastD(x) !== bench[m]) continue; refPrev[m] = localDate(x, v.t[v.t.length - 2]); }
  {
    const todo = Object.keys(recent.symbols).filter((x) => { const m = mktOf(x), d = lastD(x); return (m === "us" || m === "kr") && d && bench[m] && d < bench[m]; });
    const nowS = Math.floor(Date.now() / 1000);
    for (let i = 0; i < todo.length; i += RECENT_CONCURRENCY) {
      if (Date.now() - started > RECENT_BUDGET_MS + 12000) break;   // 메우기는 최대 12초 더
      await Promise.all(todo.slice(i, i + RECENT_CONCURRENCY).map(async (sym) => {
        try {
          const r = await fetchYahoo5d(sym); if (!r) return;
          const add = toSnapshot(sym, r, 1), cur = recent.symbols[sym], lt = cur.t[cur.t.length - 1];
          const rows = [];
          for (let k = 0; k < add.t.length; k++) if (add.t[k] > lt && localDate(sym, add.t[k]) > localDate(sym, lt)) rows.push(k);
          const m = r.meta || {}, ctp = m.currentTradingPeriod && m.currentTradingPeriod.regular;
          const closed = !(ctp && ctp.start && ctp.end && nowS >= ctp.start - 3600 && nowS < ctp.end);
          const rmt = m.regularMarketTime, rmp = m.regularMarketPrice;
          const out = { ...cur };
          ["t", "o", "h", "l", "c", "v"].forEach((f) => { out[f] = (cur[f] || []).slice(); });
          if (cur.a) out.a = cur.a.slice();
          rows.forEach((k) => { out.t.push(add.t[k]); out.o.push(add.o[k]); out.h.push(add.h[k]); out.l.push(add.l[k]); out.c.push(add.c[k]); out.v.push(add.v[k]); if (out.a) out.a.push(add.a[k]); });
          let viaMeta = 0;
          const lt2 = out.t[out.t.length - 1];
          if (closed && rmt && rmp > 0 && rmt > lt2 && localDate(sym, rmt) > localDate(sym, lt2) && localDate(sym, rmt) <= bench[mktOf(sym)]) {
            out.t.push(rmt); out.c.push(rmp); out.o.push(m.regularMarketOpen || rmp); out.h.push(m.regularMarketDayHigh || rmp); out.l.push(m.regularMarketDayLow || rmp); out.v.push(m.regularMarketVolume || 0); if (out.a) out.a.push(rmp); viaMeta = 1;
          }
          /* 장중이라 meta 종가를 못 쓰는 경우: 오늘 장이 이미 열렸고(정규장 시각이 기준일 다음 날) 빠진 날이 기준일 '하루'뿐일 때만 직전 종가로 채운다 */
          const lt3 = out.t[out.t.length - 1], bd = bench[mktOf(sym)];
          if (!closed && rmt && localDate(sym, rmt) > bd && localDate(sym, lt3) < bd) {
            const pm = await fetchPrevClose(sym), pc = pm && pm.chartPreviousClose;
            const between = add.t.filter((x) => localDate(sym, x) > localDate(sym, lt3) && localDate(sym, x) < bd).length;   // 기준일 앞에 또 빈 날이 있으면 확신할 수 없어 안 채운다
            if (pc > 0 && !between && refPrev[mktOf(sym)] === localDate(sym, lt3) && Math.abs(pc / out.c[out.c.length - 1] - 1) < 0.4) {
              const ts = Math.floor(Date.parse(bd + (mktOf(sym) === "kr" ? "T00:00:00Z" : "T13:30:00Z")) / 1000);
              out.t.push(ts); out.c.push(pc); out.o.push(pc); out.h.push(pc); out.l.push(pc); out.v.push(0); if (out.a) out.a.push(pc); viaMeta = 2;
            }
          }
          if (out.t.length > cur.t.length) {
            const prevC = cur.c[cur.c.length - 1], newC = out.c[out.c.length - 1];
            if (!(prevC > 0) || Math.abs(newC / prevC - 1) < 0.4) { recent.symbols[sym] = out; repaired++; if (viaMeta) recent.flags[sym] = (recent.flags[sym] ? recent.flags[sym] + "," : "") + (viaMeta === 2 ? "prevClose" : "metaClose"); }
          }
        } catch (e) { /* 그대로 둔다 */ }
      }));
    }
  }
  /* v12.32 해외 지수(니케이·항셍): 기준 시장이 없으니 '오늘 장이 열렸는데 바로 전 평일 봉이 비었나'로 판단해 직전 종가로 채운다.
     직전 종가가 마지막 저장 종가와 같으면(그 평일이 휴장) 채우지 않는다. 24시간 거래되는 달러지수는 진행 중인 하루가 정상이라 손대지 않는다 */
  const prevWk = (d) => { const x = new Date(d + "T00:00:00Z"); do { x.setUTCDate(x.getUTCDate() - 1); } while (x.getUTCDay() === 0 || x.getUTCDay() === 6); return x.toISOString().slice(0, 10); };
  for (const sym of ["^N225", "^HSI"]) {
    const cur = recent.symbols[sym]; if (!cur || !cur.t || !cur.t.length || Date.now() - started > RECENT_BUDGET_MS + 16000) continue;
    try {
      const pm = await fetchPrevClose(sym); if (!pm || !pm.regularMarketTime) continue;
      const lt = cur.t[cur.t.length - 1], lastD0 = localDate(sym, lt), today = localDate(sym, pm.regularMarketTime), want = prevWk(today), pc = pm.chartPreviousClose, lc = cur.c[cur.c.length - 1];
      if (today > lastD0 && want > lastD0 && prevWk(want) === lastD0 && pc > 0 && Math.abs(pc / lc - 1) > 1e-6 && Math.abs(pc / lc - 1) < 0.2) {
        const out = { ...cur }; ["t", "o", "h", "l", "c", "v"].forEach((f) => { out[f] = (cur[f] || []).slice(); }); if (cur.a) out.a = cur.a.slice();
        const ts = Math.floor(Date.parse(want + "T00:00:00Z") / 1000);
        out.t.push(ts); out.c.push(pc); out.o.push(pc); out.h.push(pc); out.l.push(pc); out.v.push(0); if (out.a) out.a.push(pc);
        recent.symbols[sym] = out; repaired++; recent.flags[sym] = (recent.flags[sym] ? recent.flags[sym] + "," : "") + "prevClose";
      }
    } catch (e) {}
  }
  const behind = [];
  for (const sym of Object.keys(recent.symbols)) {
    const m = mktOf(sym), d = lastD(sym), b = bench[m];
    if ((m === "us" || m === "kr") && d && b && d < b) behind.push(sym + " " + d.slice(5) + (recent.flags[sym] ? " (" + recent.flags[sym] + ")" : ""));
  }
  /* v12.91 코인도 늦은 것을 센다(전엔 미국·국내만) + 이번에 새로 못 받아 지난 값을 그대로 둔 종목 수를 남긴다 */
  /* v18.00 코인 기준일은 '끝난 UTC 하루'를 넘지 않는다 — 한 종목이 진행 중인 날짜로 저장되면 나머지 73개가 모두 '늦음'으로 잘못 잡혔다 */
  const coinCap = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  let coinBench = null; for (const sym of Object.keys(recent.symbols)) { if (mktOf(sym) === "coin") { const d = lastD(sym); if (d && d <= coinCap && (!coinBench || d > coinBench)) coinBench = d; } }
  if (coinBench) for (const sym of Object.keys(recent.symbols)) { if (mktOf(sym) === "coin") { const d = lastD(sym); if (d && d < coinBench) behind.push(sym + " " + d.slice(5) + " (코인)"); } }
  if (coinBench) bench.coin = coinBench;
  recent.check = { bench, behind: behind.length, repaired, kept: keptSyms.length };
  let recentSaved = null;
  if (recentOk > 0) {
    try {
      const bytes = await setJsonGz(redis, KEY.recent, recent, 14 * 86400);
      writes++; recentSaved = { ok: true, bytes };
    } catch (e) { recentSaved = { ok: false, error: String(e.message).slice(0, 160) }; }
    for (const sym of Object.keys(recent.symbols)) {
      if (!prevRecent || !prevRecent.symbols || recent.symbols[sym] !== prevRecent.symbols[sym]) entries[sym] = { ...(entries[sym] || {}), updated: today };
    }
  } else {
    recentSaved = { ok: false, error: "야후에서 한 종목도 받지 못함 — 지난 데이터 유지" };
  }

  /* ①-2 공시·구루 (v11.2) — 새 크론 없이 이 실행 안에서. 과거 전체 받기(야후)와 동시에 돌린다 (서로 다른 서버라 서로 안 막음) */
  let disc = null, discP = null;
  const left = TIME_BUDGET_MS - (Date.now() - started) - 7000;
  if (req.query.disc !== "0" && left > 5000) {
    discP = collectAll(redis, { pairs: tickPairs, dartMs: left, secMs: left, maxUpdates: 1 })
      .then((r) => { disc = r; }).catch((e) => { disc = { error: String(e.message).slice(0, 120) }; });
  } else disc = { skipped: "시간 부족 (" + Math.round(left / 1000) + "초 남음)" };

  /* ② 과거 전체 — 남은 시간 안에서, 가장 오래 안 받은 종목부터 */
  /* v13.31 과거 파일을 25년 → 30년으로 (SOXX 2001-07 상장일, QQQ 닷컴 고점까지 담기 위해).
     아직 30년으로 다시 받지 않은 파일 중 레버리지 역산에 쓰는 기초 ETF · 레버리지 상품을 맨 먼저 받는다. */
  const HIST_PRI = ["SOXX", "QQQ", "SPY", "XLK", "SOXL", "TQQQ", "UPRO", "SPXL", "SSO", "QLD", "TECL"];
  const pri = (s) => (!(entries[s] && entries[s].span >= HIST_YEARS) && HIST_PRI.indexOf(s) >= 0 ? 0 : 1);
  const stale = symbols
    .map((s) => ({ s, at: (entries[s] && entries[s].history) || "", p: pri(s) }))
    .sort((x, y) => (x.p !== y.p ? x.p - y.p : x.at < y.at ? -1 : x.at > y.at ? 1 : 0))
    .filter((x) => force || x.at !== today || x.p === 0)
    .slice(0, HISTORY_PER_RUN);
  for (let i = 0; i < stale.length; i += CONCURRENCY) {
    if (Date.now() - started > TIME_BUDGET_MS - 6000) break;   // 한 묶음(최대 8초) 여유
    await Promise.all(stale.slice(i, i + CONCURRENCY).map(async ({ s: sym }) => {
      try {
        const r = await fetchYahoo(sym, HIST_YEARS * 365.25);
        if (!r) throw new Error("no data");
        const snap = toSnapshot(sym, r, HIST_YEARS);
        if (!snap.t.length) throw new Error("empty");
        await setJsonGz(redis, KEY.chart(sym), snap, 45 * 86400);   // 45일 안에 다시 안 받으면 만료
        writes++;
        entries[sym] = { ...(entries[sym] || {}), history: today, rows: snap.t.length, updated: today, span: HIST_YEARS };
        done.push(sym);
      } catch (e) {
        failed.push(sym + ": " + String(e.message).slice(0, 40));
      }
    }));
  }

  if (discP) await discP;

  /* ②-2 전체 시장 유니버스 (v12.9) — 07시 KST(22 UTC) 실행은 S&P 500, 09시 KST(0 UTC) 실행은 코스피 200. ?universe=us|kr|0 로 지정·생략 가능.
     기존 작업(52초) 뒤에 남는 시간을 쓴다 (함수 제한 300초). 야후가 막히면 받은 만큼만 갱신하고 나머지는 지난 요약 유지. */
  let universe = null;
  {
    /* v12.29 07시(KST) 실행: 국내(어제 마감 확정) → 미국(새벽 마감 확정) 순서로 둘 다, 09시 실행: 미국에서 못 받은 종목 마저.
       예전엔 07시 미국 · 09시 국내였는데, 09시 국내는 장중이라 전날 종가 확정본과 시차가 생겼다. */
    const q = String(req.query.universe || ""), h = new Date().getUTCHours();
    const mkts = q === "0" ? [] : (q === "us" || q === "kr") ? [q] : h >= 12 ? ["kr", "us"] : ["us"];
    const res2 = [];
    for (const mkt of mkts) {
      const uniBudget = UNIVERSE_BUDGET_MS - (Date.now() - started);
      if (uniBudget < 30000) { res2.push({ skipped: "시간 부족 (" + Math.round(uniBudget / 1000) + "초 남음)", mkt }); continue; }
      try { res2.push(await collectUniverse(redis, mkt, uniBudget)); } catch (e) { res2.push({ ok: false, mkt, error: String(e.message).slice(0, 160) }); }
    }
    universe = !mkts.length ? { skipped: "universe=0" } : res2.length === 1 ? res2[0] : { ok: res2.every((x) => x.ok), mkt: mkts.join("+"), n: res2.map((x) => x.n || 0).join("+"), fresh: res2.map((x) => x.fresh || 0).join("+"), kept: res2.map((x) => x.kept || 0).join("+"), list: res2.map((x) => x.list || x.skipped || "").join(" | "), elapsedMs: res2.reduce((a, x) => a + (x.elapsedMs || 0), 0), parts: res2 };
  }

  /* ③ 목록 */
  const withHistory = symbols.filter((s) => entries[s] && entries[s].history).length;
  let manifestOk = true;
  try {
    await setJsonGz(redis, KEY.manifest, {
      generated: new Date().toISOString(),
      recentDays: RECENT_DAYS,
      complete: withHistory === symbols.length,
      symbols: entries,
    });
    writes++;
  } catch (e) { manifestOk = false; }

  /* ④ 실행 기록 — /api/config 에서 비밀값 없이 확인할 수 있게 남긴다 */
  const log = {
    at: new Date().toISOString(), elapsedMs: Date.now() - started,
    symbols: symbols.length, symbolsFrom: symSource, recentOk, kept, flagged, flags: recent.flags, recentSaved, bench: recent.check && recent.check.bench, behind: behind.slice(0, 30), behindN: behind.length, repaired, tailKept, historyUpdated: done.length,
    historyFailed: failed.length, withHistory, manifestOk, yahoo: yahooStats,
    universe: universe && { ok: universe.ok, mkt: universe.mkt, n: universe.n, fresh: universe.fresh, kept: universe.kept, failed: universe.failed, list: universe.list, h429: universe.stats && universe.stats.h429, skipped: universe.skipped, error: universe.error || universe.reason, elapsedMs: universe.elapsedMs },
    failedSample: failed.slice(0, 5), keptSample: keptSyms.slice(0, 12),
    disc: disc && { dart: disc.dart && { ok: disc.dart.ok, added: disc.dart.added, reason: disc.dart.reason || disc.dart.error }, sec: disc.sec && { ok: disc.sec.ok, updated: disc.sec.updated, reason: disc.sec.reason || disc.sec.error },
      macro: disc.macro && { ok: disc.macro.ok, got: disc.macro.got, skipped: disc.macro.skipped, errors: (disc.macro.errors || []).slice(0, 3), error: disc.macro.error },   // v12.91 매크로·공모주 결과도 기록(전엔 빠져 있었음)
      ipo: disc.ipo && { ok: disc.ipo.ok, found: disc.ipo.found, reason: disc.ipo.reason || disc.ipo.error, progress: disc.ipo.progress }, skipped: disc.skipped, error: disc.error }
  };
  try { await redisCmd(redis, ["SET", "sm:cronlog", JSON.stringify(log), "EX", String(14 * 86400)]); } catch (e) {}
  /* v12.91 실행 이력 — 최근 30번의 요약과 '문제'를 남겨 데이터 센터에서 언제 무엇이 잘못됐는지 본다 (새 키 하나, 40일 보관) */
  try {
    const P = [], D = log.disc || {}, U = log.universe;
    if (recentSaved && !recentSaved.ok) P.push("시세 저장 실패: " + (recentSaved.error || ""));
    if (kept > symbols.length * 0.1) P.push("새로 못 받은 종목 " + kept + "개(지난 값 유지)");
    if (behind.length) P.push("지수보다 늦은 종목 " + behind.length + "개");
    const yFail = Object.keys(yahooStats.http).reduce((a, k) => a + yahooStats.http[k], 0) + yahooStats.timeout + yahooStats.error; if (yFail > Math.max(20, yahooStats.ok * 0.1)) P.push("야후 실패 " + yFail + "회" + (yahooStats.http[429] ? " (429 " + yahooStats.http[429] + ")" : ""));
    if (failed.length) P.push("과거 전체 실패 " + failed.length + "종목");
    if (!manifestOk) P.push("목록 저장 실패");
    if (U && (U.error || U.ok === false)) P.push("전체 시장 요약: " + (U.error || "실패")); else if (U && U.skipped) P.push("전체 시장 요약 건너뜀: " + U.skipped);
    if (D.skipped) P.push("공시·매크로 건너뜀: " + D.skipped);
    if (D.macro && D.macro.ok === false) P.push("매크로: " + ((D.macro.errors || [])[0] || D.macro.error || "실패"));
    if (D.dart && D.dart.ok === false) P.push("공시: " + (D.dart.reason || "실패"));
    if (D.sec && D.sec.ok === false) P.push("구루 13F: " + (D.sec.reason || "실패"));
    if (D.ipo && D.ipo.ok === false) P.push("공모주: " + (D.ipo.reason || "실패"));
    const run = { at: log.at, ms: log.elapsedMs, by: ownerRun ? "manual" : "cron", ok: recentOk, kept, behind: behind.length, bench: log.bench, hist: done.length, yOk: yahooStats.ok, yFail,
      uni: U ? (U.skipped ? "skip" : U.ok === false || U.error ? "fail" : String(U.mkt || "ok")) : null,
      macro: D.macro ? (D.macro.skipped ? "same" : D.macro.ok === false ? "fail" : "ok") : D.skipped ? "skip" : null, dart: D.dart ? (D.dart.ok === false ? "fail" : "ok") : D.skipped ? "skip" : null,
      sec: D.sec ? (D.sec.ok === false ? "fail" : "ok") : D.skipped ? "skip" : null, ipo: D.ipo ? (D.ipo.ok === false ? "fail" : "ok") : D.skipped ? "skip" : null, p: P.map((x) => String(x).slice(0, 140)).slice(0, 8) };
    await redisCmd(redis, ["LPUSH", "sm:cronlog:hist", JSON.stringify(run)]); await redisCmd(redis, ["LTRIM", "sm:cronlog:hist", "0", "29"]); await redisCmd(redis, ["EXPIRE", "sm:cronlog:hist", String(40 * 86400)]);
  } catch (e) {}

  const follow = null;   // v13.97 실적 팔로업 자동 수집 제거 — 실적 발표는 화면의 안내로 알리고, 받아오기는 종목별로 직접

  res.status(200).json({
    ok: true,
    store: "redis", follow,
    at: kst(new Date().toISOString()),
    symbols: symbols.length, symbolsFrom: symSource,
    redisWrites: writes,
    historyUpdated: done.length,
    historyRemaining: symbols.length - withHistory,
    recentSymbols: recentOk, recentKept: kept, bench: recent.check && recent.check.bench, behindN: behind.length, behind: behind.slice(0, 30), repaired,
    recentSaved, manifestOk, yahoo: yahooStats,
    failed: failed.slice(0, 10),
    disc, universe,
    elapsedMs: Date.now() - started,
    note: "과거 전체는 순환 갱신, 최근 " + RECENT_DAYS + "일은 매 실행 전 종목 갱신",
  });
}
