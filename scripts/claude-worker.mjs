// v17.10 'Claude 실행기' 시작점 — 앱에서 버튼을 누르면 GitHub가 이 파일을 돌린다(.github/workflows/claude.yml)
//   쌓인 작업을 모두 처리하고, 조용해진 뒤 잠시 더 기다렸다가 스스로 꺼진다. 쌓인 작업이 없으면 연결 시험만 한다.
import { startWorker, ping } from "./claude-sub.mjs";
import { appendFileSync } from "node:fs";
const SITE = process.env.SITE_URL || "https://track-stock-tau.vercel.app", SECRET = process.env.CRON_SECRET || "";
const say = (t) => console.log(new Date(Date.now() + 9 * 3600e3).toISOString().slice(11, 19) + "  " + t), sum = (t) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + "\n"); };
if (!SECRET) { say("CRON_SECRET 비밀값이 없어요"); process.exit(1); }
const W = await startWorker({ site: SITE, secret: SECRET, say, idle: +(process.env.IDLE_MS || 100000), lanes: 3 });
if (!W.ok) { sum("앱 서버에 연결하지 못했어요 — " + W.msg); process.exit(1); }
const P = await ping(W);
if (P.ok) { say("연결 확인 — 내 Claude(" + P.model + ")가 답했어요"); sum("### 내 Claude 연결됨\n모델 " + P.model); }
else { say("연결 실패: " + P.msg); sum("### 연결 실패\n" + P.msg); process.exitCode = 1; }
const cap = setTimeout(() => { say("5시간이 지나 끝냅니다"); W.stop(0).then(() => process.exit(0)); }, 5 * 3600e3);
await W.done; clearTimeout(cap); const s = W.stats(); await W.stop(0);
say("끝 — 처리 " + s.n + "건" + (s.bad ? " · 실패 " + s.bad + "건(이유는 앱에 표시)" : "")); sum("처리 " + s.n + "건" + (s.bad ? " · 실패 " + s.bad + "건" : ""));
process.exit(process.exitCode || 0);
