// v18.02 시작 신호 — 매일 자동 작업을 'GitHub 예약'이 아니라 우리 서버가 제시간에 켠다
//   왜: GitHub 예약(schedule)은 2026년 8월 말부터 3~10시간씩 늦거나 아예 빠진다(12/23 18:07 예약이 12/24 01:27에 시작, 12/24 07:13은 오전 내내 시작 안 함).
//       사람이 누르는 실행(workflow_dispatch)은 바로 시작한다 → Vercel 크론(정해진 시각대 안에 돈다)이 대신 눌러 준다.
//   누가 부르나: ① api/cron-snapshot.js(하루 한 번짜리 크론 여러 개 = 시각대마다 한 번)  ② 운영자가 앱을 열었을 때  ③ GitHub의 늦은 예약(로봇이 due를 보고 빠진 것만)
//   필요한 값: Vercel 환경변수 GH_TOKEN (이 저장소의 Actions 쓰기 권한만). 없거나 막히면 이유를 sm:kick:last에 남기고 화면이 알려 준다.
//   하루의 기준: 한국 오전 6시에 날짜가 바뀐다 — 자정을 넘겨 돈 국내 마감 작업이 다음 날 기록으로 들어가 그날 저녁 작업을 막지 않게.
import { redisCmd } from "./_redis.js";
import { subInfo, workers, wake } from "./_sub.js";

export const SLOTS = { morning: { due: 7 * 60, from: 6 * 60 }, coin: { due: 9 * 60, from: 9 * 60 }, close: { due: 18 * 60, from: 15 * 60 + 40 } };   // 분(한국). due = 이 시각이 지나면 돌아야 함 · from = 이보다 먼저 시작한 기록은 그날 것이 아님
const H = 3600e3, S = (v, n) => String(v == null ? "" : v).slice(0, n);
export const autoDay = (o) => new Date(Date.now() + 3 * H - (o || 0) * 24 * H).toISOString().slice(0, 10);
const at0 = (day) => Date.parse(day + "T00:00:00+09:00");
/* 그날 시각보다 먼저 시작한 기록은 뺀다 (예: 어제 저녁 작업이 새벽 01:27에 돌아 오늘 것으로 적힌 것) */
export function cleanDay(d) { const R = (d && d.runs) || {}; for (const s of Object.keys(R)) if (SLOTS[s] && (R[s].start || R[s].at || 0) < at0(d.day) + SLOTS[s].from * 60e3) delete R[s]; return d; }
const REDO = /^(world|daily|report|copy|core|an|cal)$/;   // 한도 · 연결 문제로 실패했으면 다음 시각에 이어서 채울 단계
/* 지금 돌아야 하는데 안 끝난 작업 — 가장 최근 시각부터 */
export function dueList(d, cfg) {
  const now = Date.now(), t = (now - at0(d.day)) / 60e3, wd = new Date(d.day + "T00:00:00Z").getUTCDay(), out = [], run = []; if (cfg.on === false) return { due: [], run };
  for (const s of ["close", "coin", "morning"]) {
    if (cfg[s] === false || t < SLOTS[s].due || (s === "close" && (wd === 0 || wd === 6))) continue; const r = d.runs[s];
    if (r && !r.done && !r.stop && now - (r.at || r.start) < 100 * 60e3) { run.push(s); continue; }
    const bad = r && r.done && !r.stop && s === "morning" && now - (r.end || r.at) > 40 * 60e3 && (r.steps || []).some((x) => x.st === "bad" && REDO.test(x.k));
    if (!r || r.stop || !r.done || bad) out.push({ slot: s, why: !r ? "none" : r.stop ? "stop" : !r.done ? "dead" : "refill" });
  }
  return { due: out, run };
}

/* GitHub 실행 버튼을 대신 누른다 */
export async function ghRepo(rc) { const i = await subInfo(rc), E = process.env; return { repo: E.GH_REPO || i.repo || (E.VERCEL_GIT_REPO_OWNER && E.VERCEL_GIT_REPO_SLUG ? E.VERCEL_GIT_REPO_OWNER + "/" + E.VERCEL_GIT_REPO_SLUG : ""), ref: E.GH_REF || i.ref || E.VERCEL_GIT_COMMIT_REF || "main" }; }
export async function ghRun(rc, file, inputs) {
  const tok = (process.env.GH_TOKEN || "").trim(), g = await ghRepo(rc);
  if (!tok) return { ok: false, need: "GH_TOKEN", msg: "자동 시작 열쇠(GH_TOKEN)가 아직 없어요" };
  if (!g.repo) return { ok: false, need: "REPO", msg: "저장소 주소를 아직 몰라요 — GitHub에서 아무 작업이나 한 번 직접 실행하면 등록돼요" };
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 12000);
  try {
    const r = await fetch("https://api.github.com/repos/" + g.repo + "/actions/workflows/" + file + "/dispatches", { method: "POST", signal: ac.signal, headers: { authorization: "Bearer " + tok, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "stockmind", "content-type": "application/json" }, body: JSON.stringify(inputs ? { ref: g.ref, inputs } : { ref: g.ref }) });
    if (r.status === 204 || r.status === 200) return { ok: true };
    const j = await r.json().catch(() => null), m = S(j && j.message, 140);
    return { ok: false, need: r.status === 401 || r.status === 403 || r.status === 404 ? "GH_TOKEN" : "RETRY", msg: r.status === 401 ? "자동 시작 열쇠(GH_TOKEN)가 만료됐거나 잘못됐어요" : r.status === 403 || r.status === 404 ? "자동 시작 열쇠(GH_TOKEN)에 이 저장소의 Actions 쓰기 권한이 없어요" : "GitHub가 실행을 받아 주지 않았어요 (" + r.status + (m ? " · " + m : "") + ")" };
  } catch (e) { return { ok: false, need: "RETRY", msg: "GitHub에 연결하지 못했어요" }; } finally { clearTimeout(tm); }
}
/* 한 작업 켜기 — 같은 것을 40분 안에 두 번 켜지 않고, 하루 3번까지만 */
export async function kick(rc, slot, by, force) {
  const day = autoDay(), k = "sm:kick:" + day + ":" + slot;
  if (!force) { if (+(await redisCmd(rc, ["GET", k + ":n"])) >= 3) return { ok: false, need: "MAX", msg: "오늘 세 번 시작했지만 끝까지 가지 못했어요 — GitHub Actions 기록을 확인해 주세요" }; if (!(await redisCmd(rc, ["SET", k, String(Date.now()), "NX", "EX", "2400"]))) return { ok: true, st: "already" }; }
  const r = await ghRun(rc, "daily.yml", { slot, force: force ? "true" : "false" });
  if (r.ok) { if (force) await redisCmd(rc, ["SET", k, String(Date.now()), "EX", "2400"]); await redisCmd(rc, ["INCR", k + ":n"]); await redisCmd(rc, ["EXPIRE", k + ":n", "172800"]); } else await redisCmd(rc, ["DEL", k]);
  await redisCmd(rc, ["SET", "sm:kick:last", JSON.stringify({ at: Date.now(), day, slot, by, ok: !!r.ok, need: r.need || "", msg: r.msg || "" }), "EX", "864000"]);
  return Object.assign({ st: r.ok ? "started" : "fail", slot }, r);
}
/* 주기적으로 부르는 한 번 살피기 */
export async function tick(rc, by, d, cfg) {
  const out = { day: d.day }, L = dueList(d, cfg); out.due = L.due.map((x) => x.slot); out.run = L.run;
  if (L.due.length && !L.run.length) out.kick = await kick(rc, L.due[0].slot, by, false);   // 가장 최근 시각 하나만 켠다 — 나머지 빠진 것은 로봇이 이어서 채운다
  else if (!L.run.length) { const wait = +(await redisCmd(rc, ["LLEN", "sm:wq"])) || 0; if (wait && !(await workers(rc)).length) out.wake = await wake(rc); }   // 앱에서 부탁해 둔 일이 기다리고 있으면 실행기를 켠다
  /* SEC 자료 두 가지도 같은 이유로 여기서 켠다: 실적 발표문(화~토 아침 · 월~금 밤 10시대) · 13F(화요일 아침) */
  const k = new Date(Date.now() + 9 * H), h = k.getUTCHours(), wd = k.getUTCDay(), J = [];
  if (h >= 7 && h < 12 && wd >= 2) J.push(["secpr.yml", "am"]); if (h === 22 && wd >= 1 && wd <= 5) J.push(["secpr.yml", "pm"]); if (h >= 8 && h < 12 && wd === 2) J.push(["sec13f.yml", "w"]);
  for (const [f, p] of J) { const key = "sm:kick:" + d.day + ":" + f + ":" + p; if (!(await redisCmd(rc, ["SET", key, "1", "NX", "EX", "86400"]))) continue; const r = await ghRun(rc, f, null); if (!r.ok) await redisCmd(rc, ["DEL", key]); (out.sec = out.sec || []).push(f + (r.ok ? " 켬" : " " + r.msg)); }
  return out;
}
/* 화면에 보일 시작 상태 */
export async function kickState(rc, day) {
  const o = { gh: !!process.env.GH_TOKEN, repo: (await ghRepo(rc)).repo, last: null, slots: {} }; try { const t = await redisCmd(rc, ["GET", "sm:kick:last"]); o.last = t ? JSON.parse(t) : null; } catch (e) {}
  for (const s of Object.keys(SLOTS)) { const v = +(await redisCmd(rc, ["GET", "sm:kick:" + day + ":" + s]).catch(() => 0)); if (v) o.slots[s] = v; } return o;
}
