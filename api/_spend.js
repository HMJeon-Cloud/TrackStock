// v17.00 Claude 비용 장부 — 부를 때마다 '토큰 × 공식 단가 + 웹 검색 횟수'를 이번 달 합계에 더한다 (추정값 · 실제 청구는 콘솔 기준)
//   키: sm:spend:YYYY-MM (해시) — usd, n, t:<작업>(달러) / 400일 보관. 명령은 호출마다 1~2번이라 무료 한도에 영향이 거의 없다.
//   월 상한: 앱에서 정한 값(sm:auto:cfg.monthMax) → 환경변수 CLAUDE_MONTH_MAX_USD → 90달러. 넘으면 새 작업을 시작하지 않고 이유를 돌려준다.
import { redisConf, redisCmd } from "./_redis.js";
export const kstMonth = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
/* 100만 토큰당 달러 — platform.claude.com/docs/en/about-claude/pricing (2026-12-22 확인). 모르는 모델은 비싼 쪽으로 잡는다 */
const PRICE = [
  [/fable-5-2|mythos-5-2/, 8, 40, 0.2], [/fable|mythos/, 10, 50, 0.25], [/opus-5-[56]/, 4, 20, 0.2], [/opus/, 5, 25, 0.5],
  [/sonnet-5-[56]/, 2, 10, 0.1], [/sonnet-5/, 2, 10, 0.2], [/sonnet/, 3, 15, 0.3], [/haiku-5-5/, 0.1, 0.5, 0.01], [/haiku/, 1, 5, 0.1]
];
export function costOf(model, u) {
  if (!u) return 0; const p = PRICE.find((x) => x[0].test(String(model || ""))) || [null, 5, 25, 0.5];
  const inp = +u.input_tokens || 0, cw = +u.cache_creation_input_tokens || 0, cr = +u.cache_read_input_tokens || 0, out = +u.output_tokens || 0, ws = +(u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
  let i = p[1], o = p[2], r = p[3]; if (/haiku-5-5/.test(String(model)) && inp + cw + cr > 100000) { i = 0.5; o = 2.5; r = 0.05; }   // Haiku 5.5는 10만 토큰을 넘으면 단가가 오른다
  return (inp * i + cw * i * 1.25 + cr * r + out * o) / 1e6 + ws * 0.01;
}
export async function spendAdd(task, model, usage) {
  if (globalThis.SM_SUB) return 0;   // v17.10 내 Claude(구독)로 돌 때는 API 요금이 없다 — 사용 기록은 실행기가 따로 남긴다
  const usd = costOf(model, usage); if (!(usd > 0)) return 0; const rc = redisConf(); if (!rc) return usd; const k = "sm:spend:" + kstMonth(), v = usd.toFixed(6);
  try { await Promise.all([redisCmd(rc, ["HINCRBYFLOAT", k, "usd", v]), redisCmd(rc, ["HINCRBYFLOAT", k, "t:" + String(task || "etc").slice(0, 20), v]), redisCmd(rc, ["HINCRBY", k, "n", "1"])]); if (Math.random() < 0.05) await redisCmd(rc, ["EXPIRE", k, String(400 * 86400)]); } catch (e) {}
  return usd;
}
export async function monthMax(rc) { try { const t = await redisCmd(rc, ["GET", "sm:auto:cfg"]), c = t ? JSON.parse(t) : null; if (c && +c.monthMax >= 0 && c.monthMax !== "") return +c.monthMax; } catch (e) {} return +(process.env.CLAUDE_MONTH_MAX_USD || 90); }
export async function spendGet(month) {
  const rc = redisConf(), m = month || kstMonth(); if (!rc) return null;
  try { const a = (await redisCmd(rc, ["HGETALL", "sm:spend:" + m])) || [], o = {}; if (Array.isArray(a)) for (let i = 0; i + 1 < a.length; i += 2) o[a[i]] = a[i + 1]; else Object.assign(o, a);
    const by = {}; Object.keys(o).forEach((k) => { if (k.indexOf("t:") === 0) by[k.slice(2)] = +(+o[k]).toFixed(3); });
    return { month: m, usd: +(+(o.usd || 0)).toFixed(3), n: +(o.n || 0), by, max: await monthMax(rc) }; } catch (e) { return null; }
}
/* 상한 확인 — 장부를 읽지 못하면 막지 않는다(하루 횟수 상한은 따로 있음) */
export async function spendGuard() { if (globalThis.SM_SUB) return globalThis.SM_SUB.guard(); const s = await spendGet(); return s && s.usd >= s.max ? { ok: false, reason: "MONTH_MAX", msg: "이번 달 Claude 사용액이 상한에 닿았어요 — 약 $" + s.usd.toFixed(2) + " / $" + s.max + " (작업실 '오늘 결과'에서 상한을 바꿀 수 있어요)" } : null; }
