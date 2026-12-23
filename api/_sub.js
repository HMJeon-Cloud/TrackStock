// v17.10 '내 Claude(구독)' 연결 — API 요금 없이 운영자의 Claude 구독으로 AI 작업을 돌린다
//   왜 대기열인가: 구독 로그인은 Claude Code 프로그램에서만 쓸 수 있다(Vercel 함수에서 직접 부를 수 없음).
//     앱이 부탁한 일을 Redis 대기열에 쌓아 두면 → GitHub Actions에서 도는 실행기(scripts/claude-sub.mjs)가 가져가
//     같은 서버 코드(프롬프트 · 숫자 검증 · 저장)를 Claude Code로 돌리고 → 결과를 돌려놓는다. 앱은 작업 번호로 결과를 물어본다.
//   주소(새 함수 없음): /api/channel?op=wk   실행기(Bearer CRON_SECRET) · 앱(운영자 토큰)
//                      /api/channel?op=rds  실행기 전용 저장소 통로 — 정해 둔 키와 명령만
//   깨우기: 앱에서 버튼을 눌렀는데 실행기가 없으면 GitHub의 claude.yml을 켠다. Vercel 환경변수 GH_TOKEN(그 저장소의 Actions 쓰기 권한만)이 필요하다.
//     GH_TOKEN이 없어도 매일 자동 작업은 돈다(로봇이 실행기를 같이 켠다).
//   키: sm:wq(대기 목록) · sm:wj:<id>(부탁 내용) · sm:job:<id>(상태 · 결과) · sm:wk:ws(실행기 심장박동) · sm:wk:info(연결 정보) · sm:sub:YYYY-MM(사용 기록)
import { redisConf, redisCmd, setJsonGz, getJsonGzText } from "./_redis.js";

export const inWorker = () => !!globalThis.SM_SUB;
const S = (v, n) => String(v == null ? "" : v).slice(0, n), now = () => Date.now();
const kstMonth = () => new Date(now() + 9 * 3600e3).toISOString().slice(0, 7);
let CFG = null, CFG_AT = 0;
export function cfgDirty() { CFG_AT = 0; }
export async function subCfg(rc) {
  if (CFG && now() - CFG_AT < 15000) return CFG;
  let c = {}; try { const t = await redisCmd(rc, ["GET", "sm:auto:cfg"]); c = t ? JSON.parse(t) : {}; } catch (e) {}
  CFG = { model: /^(opus56|mix|save)$/.test(c.model) ? c.model : "opus56", weekMax: c.weekMax != null ? Math.max(10, Math.min(100, +c.weekMax || 85)) : 85 }; CFG_AT = now(); return CFG;
}
/* v18.00 AI 작업은 모두 내 Claude(구독)로만 돈다 — API로 가는 길은 없앴다.
   서버(Vercel)에서는 언제나 대기열로 보내고, 실행기 안에서만 바로 돈다 */
export async function useQueue(rc) { return !inWorker() && !!(rc || redisConf()); }
export async function aiReady(rc) { return inWorker() || !!(rc || redisConf()); }
export const NO_AI = { ok: false, reason: "NO_WORKER", msg: "저장소(Redis)에 연결되지 않아 내 Claude에게 일을 넘기지 못했어요 — Vercel의 KV_REST_API_URL · KV_REST_API_TOKEN을 확인해 주세요" };
/* 사용 한도(5시간 · 주간 멈춤선)에 닿았으면 이유를 돌려준다 — 실행기 안에서만 뜻이 있다 */
export async function limitGuard() { return globalThis.SM_SUB ? globalThis.SM_SUB.guard() : null; }

/* ---------- 실행기 상태 ---------- */
async function hall(rc, k) { const a = (await redisCmd(rc, ["HGETALL", k])) || [], o = {}; if (Array.isArray(a)) for (let i = 0; i + 1 < a.length; i += 2) o[a[i]] = a[i + 1]; else Object.assign(o, a); return o; }
export async function workers(rc) { const o = await hall(rc, "sm:wk:ws").catch(() => ({})), out = []; for (const w of Object.keys(o)) { let v = null; try { v = JSON.parse(o[w]); } catch (e) {} if (v && now() - v.at < 75000) out.push(Object.assign({ wid: w }, v)); else if (!v || now() - v.at > 3600e3) redisCmd(rc, ["HDEL", "sm:wk:ws", w]).catch(() => {}); } return out; }
export async function subInfo(rc) { try { const t = await redisCmd(rc, ["GET", "sm:wk:info"]); return t ? JSON.parse(t) : {}; } catch (e) { return {}; } }
async function infoPut(rc, o) { const i = Object.assign(await subInfo(rc), o); await redisCmd(rc, ["SET", "sm:wk:info", JSON.stringify(i)]); return i; }
/* GitHub의 'Claude 실행기' 켜기 */
export async function wake(rc) {
  const tok = process.env.GH_TOKEN, info = await subInfo(rc), repo = process.env.GH_REPO || info.repo, ref = process.env.GH_REF || info.ref || "main";
  if (!tok) return { ok: false, need: "GH_TOKEN", msg: "버튼으로 바로 돌리려면 Vercel에 GH_TOKEN 등록이 필요해요. 매일 자동 작업은 그대로 돌아가요 (오늘 결과 > 내 Claude 연결에 순서가 있어요)" };
  if (!repo) return { ok: false, need: "FIRST_RUN", msg: "GitHub에서 'Claude 실행기'를 한 번 직접 실행해 주세요 — 그때 저장소 주소가 자동으로 등록돼요" };
  try { if (await redisCmd(rc, ["GET", "sm:wk:waking"])) return { ok: true, st: "waking" }; } catch (e) {}
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 12000);
  try {
    const r = await fetch("https://api.github.com/repos/" + repo + "/actions/workflows/claude.yml/dispatches", { method: "POST", signal: ac.signal, headers: { authorization: "Bearer " + tok, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "stockmind", "content-type": "application/json" }, body: JSON.stringify({ ref }) });
    if (r.status === 204 || r.status === 200) { await redisCmd(rc, ["SET", "sm:wk:waking", String(now()), "EX", "150"]); return { ok: true, st: "woken" }; }
    const j = await r.json().catch(() => null), m = S(j && j.message, 120);
    return { ok: false, need: "GH_TOKEN", msg: r.status === 401 ? "GitHub 토큰(GH_TOKEN)이 만료됐거나 잘못됐어요 — 새로 만들어 Vercel에 바꿔 넣어 주세요" : r.status === 403 || r.status === 404 ? "GitHub 토큰에 이 저장소(" + repo + ")의 Actions 쓰기 권한이 없거나 claude.yml 파일이 없어요 (" + r.status + ")" : "GitHub가 실행을 받아 주지 않았어요 (" + r.status + (m ? " · " + m : "") + ")" };
  } catch (e) { return { ok: false, need: "RETRY", msg: "GitHub에 연결하지 못했어요 — 잠시 뒤 다시 눌러 주세요" }; } finally { clearTimeout(tm); }
}

/* ---------- 작업 넣기 · 상태 ---------- */
const JOB_TTL = 6 * 3600;
export async function jobRead(rc, id) { try { const t = await getJsonGzText(rc, "sm:job:" + id); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
async function jobWrite(rc, id, o) { await setJsonGz(rc, "sm:job:" + id, o, JOB_TTL); }
/* must: 화면이 기다리지 않는 일(실적 · 구루 묶음) — 실행기를 지금 켤 수 없어도 쌓아 두었다가 다음 자동 작업 때 돈다 */
export async function enqueue(rc, op, body, o) {
  o = o || {}; const id = now().toString(36) + Math.random().toString(36).slice(2, 8), task = S(o.task || (body && (body.task || body.mode)) || op, 24);
  await setJsonGz(rc, "sm:wj:" + id, { op, body, cron: o.cron ? 1 : 0, at: now(), must: o.must ? 1 : 0, task }, o.must ? 2 * 86400 : JOB_TTL);
  await jobWrite(rc, id, { st: "wait", at: now(), op, task }); await redisCmd(rc, ["RPUSH", "sm:wq", id]);
  const W = await workers(rc); if (W.length) return { ok: true, job: id, pending: true, started: true, task, wk: "alive" };
  const w = await wake(rc); if (w.ok) return { ok: true, job: id, pending: true, started: true, task, wk: w.st };
  if (o.must) return { ok: true, job: id, pending: true, started: true, task, wk: "later", msg: w.msg };
  /* v18.00 GH_TOKEN이 없어 지금 켤 수 없으면 버리지 않고 줄에 둔다 — claude.yml이 30분마다 줄을 보고 있으면 가져간다. 실행기를 한 번도 켠 적이 없으면(연결 전) 기다려도 소용없으니 이유를 돌려준다 */
  if (w.need === "GH_TOKEN" && (await subInfo(rc)).okAt) return { ok: true, job: id, pending: true, started: true, task, wk: "later", msg: "30분 안에 GitHub가 가져가 시작해요" };
  await redisCmd(rc, ["LREM", "sm:wq", "0", id]).catch(() => {}); await redisCmd(rc, ["DEL", "sm:wj:" + id]).catch(() => {});
  return { ok: false, reason: "NO_WORKER", need: w.need, msg: w.msg };
}
/* 화면이 물어보는 작업 상태 */
export async function jobView(rc, id) {
  id = S(id, 40); const J = await jobRead(rc, id);
  if (!J) return { ok: false, reason: "NO_JOB", msg: "작업을 찾지 못했어요(보관 시간이 지났어요)" };
  if (J.st === "done") return Object.assign({ job: id }, J.out);
  const sec = Math.round((now() - J.at) / 1000), W = J.op ? await workers(rc) : [];
  if (J.op && J.st === "run" && !W.some((w) => w.wid === J.wid) && now() - (J.t0 || J.at) > 90000) { const out = { ok: false, reason: "LOST", msg: "GitHub 실행이 중간에 끊겼어요 — 다시 눌러 주세요" }; await jobWrite(rc, id, { st: "done", at: now(), op: J.op, task: J.task, out }); return Object.assign({ job: id }, out); }
  const late = !process.env.GH_TOKEN;   // 바로 켤 수 없으면 30분마다 도는 예약 실행을 기다린다
  if (J.op && J.st === "wait" && !W.length && sec > (late ? 2700 : 420)) { const out = { ok: false, reason: "NO_START", msg: (late ? "45분" : "7분") + "이 지나도 GitHub 실행이 시작되지 않았어요 — GitHub Actions 화면에서 'Claude 실행기'가 막혀 있는지 확인해 주세요" }; await redisCmd(rc, ["LREM", "sm:wq", "0", id]).catch(() => {}); await jobWrite(rc, id, { st: "done", at: now(), op: J.op, task: J.task, out }); return Object.assign({ job: id }, out); }
  if (J.op && J.st === "wait" && !W.length && !late && sec > 100) await wake(rc).catch(() => {});   // 켜지다 만 경우 한 번 더 켠다(wake가 150초에 한 번으로 막는다)
  return { ok: true, pending: true, job: id, st: J.st, at: J.at, task: J.task, sec, wk: J.st === "run" ? "run" : W.length ? "alive" : late ? "later" : "waking" };
}

/* ---------- op=wk ---------- */
export async function wkHandler(req, res, robot) {
  res.setHeader("Cache-Control", "no-store"); const rc = redisConf(); if (!rc) return res.status(200).json({ ok: false, reason: "NO_REDIS" });
  if (req.method !== "POST") return res.status(405).json({ ok: false, reason: "POST만" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } } b = b || {};
  try {
    if (robot) {
      const beat = (w, o) => redisCmd(rc, ["HSET", "sm:wk:ws", S(w, 40), JSON.stringify(Object.assign({ at: now() }, o))]);
      if (b.peek) return res.status(200).json({ ok: true, wait: +(await redisCmd(rc, ["LLEN", "sm:wq"])) || 0 });   // claude.yml 예약 실행: 기다리는 일이 있는지만 본다
      if (b.hello) { const h = b.hello; await beat(h.wid, { run: [] }); await redisCmd(rc, ["DEL", "sm:wk:waking"]).catch(() => {});
        const i = await infoPut(rc, Object.assign({ seen: now(), ver: S(h.ver, 40), token: h.token ? 1 : 0 }, /^[\w.-]+\/[\w.-]+$/.test(h.repo || "") ? { repo: h.repo, ref: S(h.ref || "main", 80), priv: h.priv ? 1 : 0 } : {}));
        return res.status(200).json({ ok: true, cfg: await subCfg(rc), use: i.use || null, lim: i.lim || null, wait: +(await redisCmd(rc, ["LLEN", "sm:wq"])) || 0 }); }
      if (b.take) { const n = Math.max(0, Math.min(4, +b.take.n || 0)), jobs = []; await beat(b.take.wid, { run: (b.take.run || []).slice(0, 8).map((x) => S(x, 40)) });
        const back = b.take.nomust ? +(await redisCmd(rc, ["LLEN", "sm:wq"])) || 0 : 20;
        for (let k = 0; k < Math.min(20, back) && jobs.length < n; k++) { const id = await redisCmd(rc, ["LPOP", "sm:wq"]); if (!id) break; const t = await getJsonGzText(rc, "sm:wj:" + id).catch(() => null); if (!t) continue; const J = JSON.parse(t);
          if (b.take.nomust && J.must) { await redisCmd(rc, ["RPUSH", "sm:wq", id]); continue; }   // 사용 한도에 닿아 있음 — 다음 시각으로 남겨 둔다
          if (!J.must && now() - J.at > 45 * 60e3) { await jobWrite(rc, id, { st: "done", at: now(), op: J.op, task: J.task, out: { ok: false, reason: "OLD", msg: "너무 오래 기다려서 취소했어요 — 다시 눌러 주세요" } }); continue; }   // 화면이 이미 떠난 일에 사용량을 쓰지 않는다
          await jobWrite(rc, id, { st: "run", at: J.at, t0: now(), op: J.op, task: J.task, wid: S(b.take.wid, 40) }); jobs.push({ id, op: J.op, body: J.body, cron: J.cron, task: J.task }); }
        return res.status(200).json({ ok: true, jobs }); }
      if (b.done) { const d = b.done; await jobWrite(rc, S(d.id, 40), { st: "done", at: now(), op: S(d.op, 12), task: S(d.task, 24), out: d.out }); await redisCmd(rc, ["DEL", "sm:wj:" + S(d.id, 40)]).catch(() => {}); return res.status(200).json({ ok: true }); }
      if (b.beat) { await beat(b.beat.wid, { run: (b.beat.run || []).slice(0, 8).map((x) => S(x, 40)) }); if (b.beat.info) { const i = b.beat.info, o = { seen: now() }; if (i.use) o.use = i.use; if ("lim" in i) o.lim = i.lim; if ("err" in i) o.err = i.err; if (i.okAt) { o.okAt = i.okAt; o.model = S(i.model, 60); } await infoPut(rc, o); } CFG_AT = 0; return res.status(200).json({ ok: true, cfg: await subCfg(rc) }); }
      if (b.used) { const k = "sm:sub:" + kstMonth(), u = b.used; await redisCmd(rc, ["HINCRBY", k, "n", "1"]); await redisCmd(rc, ["HINCRBY", k, "tok", String(Math.round(+u.tok || 0))]); await redisCmd(rc, ["HINCRBY", k, "t:" + S(u.task || "etc", 20), "1"]); if (Math.random() < 0.05) await redisCmd(rc, ["EXPIRE", k, String(400 * 86400)]); return res.status(200).json({ ok: true }); }
      if (b.bye) { await redisCmd(rc, ["HDEL", "sm:wk:ws", S(b.bye.wid, 40)]); return res.status(200).json({ ok: true, wait: +(await redisCmd(rc, ["LLEN", "sm:wq"])) || 0 }); }
      return res.status(400).json({ ok: false, reason: "요청 형식" });
    }
    if (b.job) return res.status(200).json(await jobView(rc, b.job));
    if (b.status) return res.status(200).json(await subStatus(rc));
    if (b.wake) { const W = await workers(rc); return res.status(200).json(W.length ? { ok: true, st: "alive" } : await wake(rc)); }
    return res.status(400).json({ ok: false, reason: "요청 형식" });
  } catch (e) { return res.status(200).json({ ok: false, reason: "ERROR", msg: S(e.message, 160) }); }
}
export async function subStatus(rc) {
  const c = await subCfg(rc), i = await subInfo(rc), W = await workers(rc), m = await hall(rc, "sm:sub:" + kstMonth()).catch(() => ({})), by = {}; Object.keys(m).forEach((k) => { if (k.indexOf("t:") === 0) by[k.slice(2)] = +m[k]; });
  return { ok: true, model: c.model, weekMax: c.weekMax, info: { okAt: i.okAt || 0, model: i.model || "", seen: i.seen || 0, repo: i.repo || "", priv: i.priv, use: i.use || null, lim: i.lim && i.lim.until > now() ? i.lim : null, err: i.err || null, token: i.token }, alive: W.length, running: W.reduce((a, w) => a + (w.run || []).length, 0), wait: +(await redisCmd(rc, ["LLEN", "sm:wq"]).catch(() => 0)) || 0, gh: !!(process.env.GH_TOKEN), month: { n: +(m.n || 0), tok: +(m.tok || 0), by } };
}

/* ---------- op=rds : 실행기가 쓰는 저장소 통로 (Upstash REST와 같은 모양) ---------- */
const CMD = /^(GET|SET|DEL|INCR|EXPIRE|HGETALL|HGET|HSET|HINCRBY|HINCRBYFLOAT)$/, KEYOK = /^sm:(kv:cfg:follow|claude:|copy:|ai:|guruai|gurucfg$|gurujob|guruprof$|follow:|daily:)/, READONLY = /^sm:(auto:cfg$|recent$|chart:|guru$)/;
export async function rdsHandler(req, res) {
  res.setHeader("Cache-Control", "no-store"); const rc = redisConf(); if (!rc) return res.status(200).json({ error: "NO_REDIS" });
  let a = req.body; if (typeof a === "string") { try { a = JSON.parse(a); } catch (e) { a = null; } }
  const c = Array.isArray(a) ? String(a[0]).toUpperCase() : "", k = Array.isArray(a) ? String(a[1] || "") : "";
  if (!CMD.test(c) || !(KEYOK.test(k) || (READONLY.test(k) && c === "GET"))) return res.status(200).json({ error: "허용하지 않는 요청 " + c + " " + k.slice(0, 40) });
  try { return res.status(200).json({ result: await redisCmd(rc, a) }); } catch (e) { return res.status(200).json({ error: S(e.message, 160) }); }
}
