// v17.00 자동 작업(로봇) 창구 — /api/channel?op=auto (POST)
//   로봇(GitHub Actions)은 Authorization: Bearer CRON_SECRET, 앱은 운영자 토큰(x-owner)으로 부른다.
//   { hello:1 }            로봇 전용: 운영자 토큰 · 설정 · 오늘 기록
//   { get:1, day? }        기록 · 설정 (day 없으면 오늘 + 최근 7일 요약 + 시각마다 가장 최근에 나온 결과)
//   { tick:1 }             v18.02 빠진 작업이 있으면 GitHub에 시작 신호를 보낸다 · { kick:{ slot, force? } } 고른 작업을 바로 켠다(운영자)
//   { cfg:{...} }          설정 저장(켜고 끄기 · 하루 개수 · 멈춤선)
//   { log:{ day, slot, run } }   실행 기록 한 덩어리 저장(슬롯마다 하나, 10일 보관)
//   { img:{ day, slot, d, i, b64 } }  완성 카드 JPEG 저장(3~4일 보관) · { imgget:{ day, slot, d, i } } 읽기
//   저장소: 기존 Upstash Redis. 서버 함수·크론을 늘리지 않는다.
import { redisConf, redisCmd, setJsonGz, getJsonGzText } from "./_redis.js";
import { ownerToken } from "./_owner.js";
import { subStatus, cfgDirty } from "./_sub.js";
import { autoDay, cleanDay, dueList, tick, kick, kickState } from "./_tick.js";
const DAY = /^\d{4}-\d{2}-\d{2}$/, SLOT = /^(morning|coin|close|manual)$/;
export const AUTO_DEF = { on: true, morning: true, coin: true, close: true, world: true, daily: true, report: 2, copy: 3, follow: true, guru: true, deep: true, an: 1, followN: 3, guruN: 4, model: "opus56", weekMax: 85 };
export async function cfgGet(rc) { try { const t = await redisCmd(rc, ["GET", "sm:auto:cfg"]); return Object.assign({}, AUTO_DEF, t ? JSON.parse(t) : {}); } catch (e) { return Object.assign({}, AUTO_DEF); } }
export async function dayGet(rc, day) { try { const t = await getJsonGzText(rc, "sm:auto:" + day); return t ? cleanDay(JSON.parse(t)) : { day, runs: {} }; } catch (e) { return { day, runs: {} }; } }
export async function tickNow(rc, by) { return tick(rc, by, await dayGet(rc, autoDay()), await cfgGet(rc)); }
export async function autoHandler(req, res, robot) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false, reason: "POST만" });
  const rc = redisConf(); if (!rc) return res.status(200).json({ ok: false, reason: "NO_REDIS" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b) return res.status(400).json({ ok: false, reason: "본문 필요" });
  try {
    if (b.hello) { if (!robot) return res.status(401).json({ ok: false, reason: "ROBOT_ONLY" }); const c = await cfgGet(rc), t = await dayGet(rc, autoDay()); return res.status(200).json({ ok: true, owner: ownerToken(), cfg: c, today: t, day: autoDay(), due: dueList(t, c).due, sub: await subStatus(rc) }); }
    if (b.mark && robot && /^(morning|coin|close)$/.test(b.mark)) { await redisCmd(rc, ["SET", "sm:kick:" + autoDay() + ":" + b.mark, String(Date.now()), "EX", "2400"]); return res.status(200).json({ ok: true }); }   // 로봇이 막 시작함 — 첫 기록이 올라오기 전에 또 켜지 않게
    if (b.tick) return res.status(200).json({ ok: true, tick: await tickNow(rc, robot ? "robot" : "app"), kick: await kickState(rc, autoDay()) });
    if (b.kick) { const s = b.kick.slot; if (!/^(morning|coin|close)$/.test(s)) return res.status(400).json({ ok: false, reason: "작업 이름" }); const r = await kick(rc, s, "button", !!b.kick.force); return res.status(200).json(Object.assign({}, r, { kick: await kickState(rc, autoDay()) })); }
    if (b.cfg && typeof b.cfg === "object") {
      const c = await cfgGet(rc); ["on", "morning", "coin", "close", "world", "daily", "follow", "guru", "deep"].forEach((k) => { if (b.cfg[k] != null) c[k] = !!b.cfg[k]; });
      if (b.cfg.report != null) c.report = Math.max(0, Math.min(5, +b.cfg.report || 0)); if (b.cfg.copy != null) c.copy = Math.max(0, Math.min(10, +b.cfg.copy || 0)); [["an", 3], ["followN", 6], ["guruN", 10]].forEach(([k, hi]) => { if (b.cfg[k] != null) c[k] = Math.max(0, Math.min(hi, +b.cfg[k] || 0)); });
      delete c.via; delete c.monthMax; if (/^(opus56|mix|save)$/.test(b.cfg.model || "")) c.model = b.cfg.model; if (b.cfg.weekMax != null) c.weekMax = Math.max(10, Math.min(100, +b.cfg.weekMax || 85));
      cfgDirty(); await redisCmd(rc, ["SET", "sm:auto:cfg", JSON.stringify(c)]); return res.status(200).json({ ok: true, cfg: c });
    }
    if (b.log) {
      const { day, slot, run } = b.log; if (!DAY.test(day) || !SLOT.test(slot) || !run) return res.status(400).json({ ok: false, reason: "기록 형식" });
      if (JSON.stringify(run).length > 200000) return res.status(400).json({ ok: false, reason: "TOO_BIG" });
      const d = await dayGet(rc, day); d.runs[slot] = Object.assign({ at: Date.now() }, run); await setJsonGz(rc, "sm:auto:" + day, d, 10 * 86400); return res.status(200).json({ ok: true });
    }
    if (b.img) {
      const x = b.img; if (!DAY.test(x.day) || !SLOT.test(x.slot) || !(x.d >= 0 && x.d < 60) || !(x.i >= 0 && x.i < 40) || typeof x.b64 !== "string" || x.b64.length > 900000 || !/^[A-Za-z0-9+/=]+$/.test(x.b64)) return res.status(400).json({ ok: false, reason: "카드 형식" });
      await redisCmd(rc, ["SET", ["sm:auto:img", x.day, x.slot, x.d, x.i].join(":"), x.b64, "EX", String((x.slot === "close" ? 4 : 3) * 86400)]); return res.status(200).json({ ok: true });
    }
    if (b.imgget) { const x = b.imgget; if (!DAY.test(x.day) || !SLOT.test(x.slot)) return res.status(400).json({ ok: false, reason: "카드 형식" }); const t = await redisCmd(rc, ["GET", ["sm:auto:img", x.day, x.slot, +x.d, +x.i].join(":")]); return res.status(200).json(t ? { ok: true, b64: t } : { ok: false, reason: "NONE" }); }
    if (b.get) {
      if (b.day && DAY.test(b.day)) return res.status(200).json({ ok: true, day: await dayGet(rc, b.day) });
      const days = await Promise.all([0, 1, 2, 3, 4, 5, 6].map((o) => dayGet(rc, autoDay(o))));
      const hist = days.map((d) => ({ day: d.day, runs: Object.keys(d.runs || {}).map((s) => { const r = d.runs[s], S = r.steps || []; return { slot: s, at: r.at, done: !!r.done, ok: S.filter((x) => x.st === "ok").length, bad: S.filter((x) => x.st === "bad").map((x) => x.t), warn: S.filter((x) => x.st === "warn").length, decks: (r.decks || []).length }; }) }));
      /* 시각마다 가장 최근에 카드가 나온 날의 기록 — 오늘 것이 나오기 전까지 화면이 비지 않게 (카드 그림 보관: 아침 · 코인 3일, 국내 마감 4일) */
      const last = {}, c = await cfgGet(rc), D = dueList(days[0], c); ["morning", "coin", "close"].forEach((s) => { const x = days.slice(1, s === "close" ? 5 : 3).find((d) => d.runs[s] && (d.runs[s].decks || []).length); if (x) last[s] = { day: x.day, run: x.runs[s] }; });
      return res.status(200).json({ ok: true, today: days[0], last, hist, cfg: c, due: D.due, kick: await kickState(rc, days[0].day), sub: await subStatus(rc) });
    }
    return res.status(400).json({ ok: false, reason: "요청 형식" });
  } catch (e) { return res.status(200).json({ ok: false, reason: "ERROR", msg: String(e.message).slice(0, 160) }); }
}
