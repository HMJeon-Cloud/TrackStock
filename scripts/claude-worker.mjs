// v17.10 'Claude 실행기' 시작점 — 앱에서 버튼을 누르면 GitHub가 이 파일을 돌린다(.github/workflows/claude.yml)
//   쌓인 작업을 모두 처리하고, 조용해진 뒤 1분 더 기다렸다가(이어서 누를 수 있으니) 스스로 꺼진다. 쌓인 작업이 없으면 연결 시험만 하고 바로 꺼진다.
import { startWorker, ping } from "./claude-sub.mjs";
import { appendFileSync } from "node:fs";
const NM = { world: "시장·세계 정리", daily: "오늘 브리핑", report: "리포트 글", copy: "업로드 글", check: "글 검수", plan: "카드 기획", card: "카드 문구", image: "카드 그림", analyst: "종목 분석", inspect: "분석 재검토", guruN: "구루 발언 조사", guruA: "구루 해석", guruS: "구루 종합", follow: "실적 판정", followF: "실적 재무 숫자", followC: "실적 빈칸 채우기", followR: "실적 발표·콜 조사", followD: "실적 본문", followX: "실적 심화", followG: "실적 누락 점검" };
const SITE = process.env.SITE_URL || "https://track-stock-tau.vercel.app", SECRET = process.env.CRON_SECRET || "";
const say = (t) => console.log(new Date(Date.now() + 9 * 3600e3).toISOString().slice(11, 19) + "  " + t), sum = (t) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + "\n"); };
if (!SECRET) { say("CRON_SECRET 비밀값이 없어요"); process.exit(1); }
const W = await startWorker({ site: SITE, secret: SECRET, say, idle: +(process.env.IDLE_MS || 60000), lanes: 3 });
if (!W.ok) { sum("앱 서버에 연결하지 못했어요 — " + W.msg); process.exit(1); }
const P = await ping(W);
if (P.ok) { say("연결 확인 — 내 Claude(" + P.model + ")가 답했어요"); sum("### 내 Claude 연결됨\n모델 " + P.model); }
else { say("연결 실패: " + P.msg); sum("### 연결 실패\n" + P.msg); process.exitCode = 1; }
const cap = setTimeout(() => { say("5시간이 지나 끝냅니다"); W.stop(0).then(() => process.exit(0)); }, 5 * 3600e3);
await W.done; clearTimeout(cap); const s = W.stats(); await W.stop(0);
say("끝 — 처리 " + s.n + "건" + (s.bad ? " · 실패 " + s.bad + "건(이유는 앱에 표시)" : "")); const LG = W.SUB.log.filter((x) => x.task !== "ping"); sum(LG.length ? "\n### 처리한 작업 " + s.n + "건" + (s.bad ? " (실패 " + s.bad + "건)" : "") + "\n\n| 작업 | 모델 | 걸린 시간 |\n|---|---|---|\n" + LG.map((x) => "| " + (NM[x.task] || x.task) + " | " + x.model.replace(/^claude-/, "") + " | " + x.sec + "초 |").join("\n") : "\n기다리던 작업이 없어 연결 시험만 했어요.");
process.exit(process.exitCode || 0);
