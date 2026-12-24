// 매일 자동 작업 로봇 (v18.02) — GitHub Actions에서 돈다. 사람이 앱에서 누르던 순서를 그대로 대신 누른다.
//   ① 서버에 시세 수집을 시킨다(필요할 때만)  ② 크롬으로 앱을 열고 atRun(slot)을 부른다(autox.js)  ③ 끝날 때까지 지켜보며 기록을 남긴다
//   AI 작업은 이 로봇이 함께 켜는 실행기(claude-sub.mjs)가 내 Claude 구독으로 처리한다.
//   필요한 비밀값: CRON_SECRET (이미 등록된 것 그대로) · CLAUDE_CODE_OAUTH_TOKEN (구독 토큰). 로봇이 앱에 들어갈 때 쓰는 운영자 토큰은 서버가 그 자리에서 내주고, 기록에는 가려서 남지 않는다.
//   쓰는 법: SLOT=morning|coin|close  FORCE=1(오늘 이미 끝났어도 다시)  node robot.mjs
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { readFileSync, appendFileSync } from "node:fs"; import { createHash } from "node:crypto";
const SITE = (process.env.SITE_URL || "https://track-stock-tau.vercel.app").replace(/\/$/, ""), SECRET = process.env.CRON_SECRET || "", FORCE = /^(1|true)$/.test(process.env.FORCE || "");
const kst = () => new Date(Date.now() + 9 * 3600e3), say = (t) => console.log(kst().toISOString().slice(11, 19) + "  " + t), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* 무엇을 돌릴지: 시작 신호(Vercel 크론 · 앱 버튼 · 손으로 누른 실행)는 SLOT을 적어 보낸다. GitHub 예약은 몇 시간씩 늦게 오므로 어떤 예약인지는 보지 않고, 서버에 물어 '아직 안 끝난 것'만 돌린다(main의 DUE) */
let SLOT = (() => { const s = process.env.SLOT || ""; if (/^(morning|coin|close)$/.test(s)) return s; const c = process.env.CRON || "", h = kst().getUTCHours(); return /^(13|52) 22/.test(c) ? "morning" : /^17 0/.test(c) ? "coin" : /^(7|49) 9/.test(c) ? "close" : h < 9 ? "morning" : h < 15 ? "coin" : "close"; })();
async function call(path, body, ms) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms || 60000);
  try { const r = await fetch(SITE + path, { method: body ? "POST" : "GET", signal: ac.signal, headers: Object.assign({ Authorization: "Bearer " + SECRET }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); return { s: r.status, j }; }
  finally { clearTimeout(tm); }
}
const auto = (b, ms) => call("/api/channel?op=auto", b, ms);
async function fail(day, msg) { say("실패: " + msg); try { await auto({ log: { day, slot: SLOT, run: { slot: SLOT, by: "robot", start: Date.now(), end: Date.now(), done: true, stop: msg, steps: [], decks: [] } } }); } catch (e) {} process.exitCode = 1; }
/* 시세 수집: 아침·코인은 이미 있는 크론이 했으면 건너뛰고, 마감은 국내만 새로 받는다 */
async function collect() {
  let last = null; try { const c = await call("/api/config?t=" + Date.now(), null, 30000); last = c.j && c.j.runs && c.j.runs[0]; } catch (e) {}
  const age = last && last.at ? (() => { const m = String(last.at).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/); return m ? (Date.now() - Date.UTC(+m[1], m[2] - 1, +m[3], +m[4] - 9, +m[5])) / 60000 : 1e9; })() : 1e9;
  if (age < (SLOT === "coin" ? 25 : SLOT === "close" ? 40 : 80)) { say("시세 수집은 " + Math.round(age) + "분 전에 끝나 있어 건너뜀"); return; }
  say("시세 수집 시작 (최대 5분)");
  try { const r = await call("/api/cron-snapshot" + (SLOT === "close" ? "?universe=kr&disc=0" : SLOT === "coin" ? "?universe=0" : ""), null, 310000); say("시세 수집 " + (r.s === 200 ? "끝 — 새로 받은 종목 " + ((r.j && (r.j.recentOk ?? (r.j.log && r.j.log.recentOk))) ?? "?") : "응답 " + r.s)); }
  catch (e) { say("시세 수집 응답이 늦어요(" + e.name + ") — 서버에서 계속 도는 중일 수 있어 1분 기다린 뒤 이어 감"); await sleep(60000); }
}
/* 올린 파일 점검: scripts/files.json(버전마다 만든 파일 목록과 지문)과 저장소를 견준다. 웹에서 손으로 올리다 일부가 빠지면 여기서 이름을 바로 알려 준다 */
function checkFiles() {
  const root = process.env.APP_ROOT; if (!root) return null; let M; try { M = JSON.parse(readFileSync(root + "/scripts/files.json", "utf8")); } catch (e) { return null; }
  const gone = [], old = []; for (const f of Object.keys(M.files)) { let t; try { t = readFileSync(root + "/" + f); } catch (e) { gone.push(f); continue; } if (createHash("sha1").update(t.toString("utf8").replace(/\r\n/g, "\n")).digest("hex").slice(0, 10) !== M.files[f]) old.push(f); }
  return { v: M.v, gone, old };
}
const sum = (t) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + "\n"); };
async function main() {
  if (!SECRET) { say("CRON_SECRET 비밀값이 없어요 — 저장소 Settings > Secrets and variables > Actions 를 확인하세요"); process.exit(1); }
  say("시작: " + SLOT + " · " + SITE);
  const F = checkFiles(); if (F && F.old.length) { say("v" + F.v + "과 내용이 다른 파일 " + F.old.length + "개: " + F.old.join(", ")); sum("> [!WARNING]\n> v" + F.v + "과 내용이 다른 파일이 있어요 — 예전 파일이 남아 있을 수 있어요: " + F.old.join(", ") + "\n"); }
  if (F && F.gone.length) { const m = "저장소에 올라가지 않은 파일이 있어요 — " + F.gone.join(", ") + ". GitHub에 올린 뒤 다시 실행해 주세요"; sum("### 멈춤\n" + m); await fail(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), m); return; }
  let H = null; for (let i = 0; i < 3 && !H; i++) { try { const r = await auto({ hello: 1 }); if (r.j && r.j.ok) H = r.j; else if (r.s === 401) { say("서버가 거절했어요(401) — GitHub의 CRON_SECRET이 Vercel의 값과 다르거나, v17.00이 아직 배포되지 않았어요"); process.exit(1); } else say("인사 응답 " + r.s + " " + ((r.j && r.j.reason) || "")); } catch (e) { say("서버 연결 실패: " + e.message); } if (!H) await sleep(15000); }
  if (!H) { say("서버에 연결하지 못했어요"); process.exit(1); }
  if (H.owner) console.log("::add-mask::" + H.owner);
  if (H.cfg.on === false || H.cfg[SLOT] === false) { say("앱 설정에서 꺼 두어 끝냄"); return; }
  const DUE = Array.isArray(H.due) ? H.due.map((x) => x.slot) : null;
  if (DUE && process.env.CRON && !process.env.SLOT && !FORCE) { if (!DUE.length) { say("빠진 작업이 없어요 — 끝냄"); sum("빠진 작업이 없어 바로 끝냈어요"); return; } SLOT = DUE[0]; say("아직 안 끝난 작업: " + DUE.join(", ") + " → " + SLOT + "부터"); }
  const prev = H.today && H.today.runs && H.today.runs[SLOT]; if (prev && prev.done && !prev.stop && prev.by === "robot" && !FORCE && !(DUE && DUE.includes(SLOT))) { say("오늘 이 시각 작업은 이미 끝났어요"); return; }
  await auto({ mark: SLOT }).catch(() => {});
  await collect();
  /* 내 Claude 실행기를 같이 켠다 — 앱이 부탁하는 정리 · 글 · 분석을 이 안에서 바로 처리한다 */
  let W = null; { try { const M = await import(pathToFileURL((process.env.APP_ROOT || process.cwd()) + "/scripts/claude-sub.mjs").href); W = await M.startWorker({ site: SITE, secret: SECRET, say, lanes: 3 }); if (W.ok) { const P = await M.ping(W); say(P.ok ? "내 Claude 연결 확인 (" + P.model + ")" : "내 Claude 연결 실패 — " + P.msg + " · AI가 필요 없는 카드는 그대로 만들어요"); if (!P.ok && /TOKEN/.test(P.reason || "")) process.exitCode = 1; } } catch (e) { say("실행기를 켜지 못했어요: " + String(e.message).slice(0, 160)); } }
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : { channel: "chrome" });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ko-KR", timezoneId: "Asia/Seoul" }), p = await ctx.newPage();
    p.on("dialog", (d) => d.dismiss().catch(() => {})); p.on("pageerror", (e) => say("화면 오류: " + String(e.message).slice(0, 160)));
    if (process.env.ROBOT_ROUTE) { const m = await import(process.env.ROBOT_ROUTE); await m.default(p); }   // 시험용
    await p.addInitScript((t) => { try { localStorage.setItem("sm.owner", t); localStorage.setItem("sm.cardSize", "post"); localStorage.setItem("sm.storageWarnDismissed", "1"); localStorage.setItem("sm.cloudOfferDismissed", "1"); } catch (e) {} }, H.owner);
    let ready = false; for (let i = 0; i < 3 && !ready; i++) { try { await p.goto(SITE + "/", { waitUntil: "domcontentloaded", timeout: 60000 }); await p.waitForFunction(() => typeof atRun === "function" && typeof isOwner === "function" && isOwner(), null, { timeout: 60000 }); ready = true; } catch (e) { say("앱 열기 " + (i + 1) + "번째 실패: " + String(e.message).split("\n")[0].slice(0, 140)); await sleep(10000); } }
    if (!ready) return await fail(H.day, "앱을 열지 못했어요 — 배포 상태를 확인하세요");
    say("앱을 열었어요 (v" + (await p.evaluate(() => (typeof SM_VER !== "undefined" ? SM_VER : "?"))) + ")");
    const runSlot = async (slot, force) => {
      await p.evaluate(([s, f, q]) => { window.__at = null; atRun(s, { robot: true, force: f, fast: q }).then((r) => { window.__at = r || { stop: "이미 실행 중" }; }, (e) => { window.__at = { stop: e.message }; }); }, [slot, force, !!process.env.ROBOT_FAST]);
      const t0 = Date.now(), seen = {}; let last = [];
      while (Date.now() - t0 < 200 * 60000) {
        await sleep(process.env.ROBOT_FAST ? 700 : 4000);
        const s = await p.evaluate(() => ({ done: window.__at, steps: AT.run ? AT.run.steps.map((x) => ({ k: x.k, t: x.t, st: x.st, msg: x.msg, ms: x.ms })) : null }));
        ((s.done && s.done.steps) || s.steps || []).forEach((x) => { if (x.st !== "run" && !seen[x.k]) { seen[x.k] = 1; say({ ok: "[됨]    ", warn: "[확인]  ", bad: "[실패]  ", skip: "[건너뜀]" }[x.st] + " " + x.t + " — " + x.msg); } });
        if (s.steps && s.steps.length) last = s.steps;
        if (s.done) return s.done.steps ? s.done : Object.assign({ steps: last, decks: [] }, s.done);   // 도중에 끊겨도 어디까지 했는지는 남긴다
      }
      return null;
    };
    const R = await runSlot(SLOT, FORCE); if (!R) return await fail(H.day, "200분 안에 끝나지 않아 멈췄어요");
    /* 앞 시각의 작업이 빠졌거나 AI 단계가 실패했으면(한도 · 연결) 이어서 채운다 — 이미 끝난 정리는 다시 하지 않는다 */
    const tried = { [SLOT]: 1 }, NM = { morning: "아침", coin: "코인", close: "국내 마감" };
    for (let k = 0; k < 2; k++) { let due = []; try { const h = await auto({ hello: 1 }); due = ((h.j && h.j.due) || []).map((x) => x.slot); } catch (e) {} const n = due.find((s) => !tried[s]); if (!n) break; tried[n] = 1; say(NM[n] + " 작업에 빠진 것이 있어 이어서 채워요"); const M2 = await runSlot(n, false); if (M2) say(NM[n] + " 보충 끝 — 카드 " + (M2.decks || []).length + "묶음 · 실패 " + (M2.steps || []).filter((x) => x.st === "bad").length + "단계"); }
    if (R.stop) { say("중단: " + R.stop); process.exitCode = 1; }
    const bad = (R.steps || []).filter((x) => x.st === "bad").length, n = (R.decks || []).reduce((a, d) => a + d.n, 0);
    say("끝 — 카드 " + (R.decks || []).length + "묶음 " + n + "장 · 실패 " + bad + "단계" + (R.saved ? "" : " · 마지막 기록 저장 실패"));
    if (process.env.GITHUB_STEP_SUMMARY) { const fs = await import("fs"); fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "## " + ({ morning: "아침 작업", coin: "코인 작업", close: "국내 마감 작업" }[SLOT] || SLOT) + "\n\n" + (R.stop ? "### 멈춘 이유\n" + R.stop + "\n\n" : "") + (R.head ? "> " + R.head + "\n\n" : "") + "| 단계 | 결과 | 내용 |\n|---|---|---|\n" + (R.steps || []).map((x) => "| " + x.t + " | " + ({ ok: "됨", warn: "확인", bad: "실패", skip: "건너뜀" }[x.st] || x.st) + " | " + String(x.msg).replace(/\|/g, "/").replace(/\n/g, " ") + " |").join("\n") + "\n"); }
    if (W && W.ok) { await W.stop(40 * 60000); const q = W.SUB.use; if (q && q.five) say("구독 사용량 — 5시간 " + Math.round(q.five.u * 100) + "%" + (q.week ? " · 주간 " + Math.round(q.week.u * 100) + "%" : "")); W = null; }   // 뒤에서 도는 실적 · 구루까지 마친다
  } finally { await browser.close(); if (W && W.ok) await W.stop(0).catch(() => {}); }
}
main().then(() => process.exit(process.exitCode || 0)).catch(async (e) => { await fail(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), "로봇 오류: " + String(e.message).split("\n")[0].slice(0, 200)); });
