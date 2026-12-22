// /api/channel — 채널 발행용 '미국 증시 데일리 브리핑' 글 (JSON {text, asOf, ...})
//   아침 수집 데이터(Redis) + 네이버 뉴스 제목으로 만든다. CDN 30분 캐시. 운영자 페이지(채널 탭)가 보여준다.
import { autoHandler } from "./_auto.js";
import { wkHandler, rdsHandler } from "./_sub.js";
import { aiHandler } from "./_aicard.js";
import { redisConf, getJsonGzText, setJsonGz, redisCmd, KEY } from "./_redis.js";
import { composeDaily } from "./_compose.js";
import { loadTickerPairs } from "./_tickers.js";
import { reqIsOwner } from "./_owner.js";
import { krHandler } from "./_kr.js";
import { collectAll, saveGurusFromUpload } from "./_disc.js";
import { guruHandler } from "./_guru.js";
import { copyHandler } from "./_copy.js";
import { claudeHandler } from "./_claude.js";
import { kvHandler } from "./_kv.js";
import { followHandler } from "./_follow.js";   // v13.70 실적 팔로업 자동 수집   // v12.62 작은 공용 저장소
import { verifyHandler } from "./_verify.js";

export async function loadNames(origin) {
  const { pairs } = await loadTickerPairs(origin);
  const out = {};
  pairs.forEach(([sym, name]) => { if (!out[sym]) out[sym] = name.replace(/\s*\(.*?\)\s*/g, "").trim() || name; });
  return out;
}
export async function buildDaily(origin) {
  const redis = redisConf();
  if (!redis) return { ok: false, reason: "NO_REDIS" };
  const t = await getJsonGzText(redis, KEY.recent);
  if (!t) return { ok: false, reason: "NO_DATA" };
  const recent = JSON.parse(t);
  let names = {}; try { names = await loadNames(origin); } catch (e) {}
  let news = [];
  try {
    const r = await fetch(origin + "/api/news?type=market&cat=world&size=8");
    const j = await r.json(); news = (j && j.items) || [];
  } catch (e) {}
  const out = composeDaily(recent, names, news);
  return { ok: true, ...out, generated: recent.generated };
}
export default async function handler(req, res) {
  // v11.2.7 GitHub Actions가 받은 13F 올리기 — CRON_SECRET(Bearer)으로 확인 (운영자 토큰과 별개)
  if (req.query.op === "guruput") return guruPut(req, res);
  // v13.70 아침 수집기가 부르는 실적 팔로업 자동 수집 — CRON_SECRET(Bearer)으로 확인
  if (req.query.op === "follow" && process.env.CRON_SECRET && String(req.headers.authorization || "") === "Bearer " + process.env.CRON_SECRET) return followHandler(req, res, true);
  // v14.80 구루 '한 번에 처리' — 다음 차례 이어 달리기 · 13F 수집 뒤 자동 실행 (CRON_SECRET)
  if (req.query.op === "guru" && process.env.CRON_SECRET && String(req.headers.authorization || "") === "Bearer " + process.env.CRON_SECRET) return guruHandler(req, res, true);
  // v17.00 매일 자동 작업(로봇) — CRON_SECRET(Bearer) · 앱 화면은 아래에서 운영자 토큰으로
  if (req.query.op === "auto" && process.env.CRON_SECRET && String(req.headers.authorization || "") === "Bearer " + process.env.CRON_SECRET) return autoHandler(req, res, true);
  // v17.10 내 Claude(구독) 실행기 — 작업 주고받기(wk) · 저장소 통로(rds). CRON_SECRET(Bearer)
  if ((req.query.op === "wk" || req.query.op === "rds") && process.env.CRON_SECRET && String(req.headers.authorization || "") === "Bearer " + process.env.CRON_SECRET) return req.query.op === "wk" ? wkHandler(req, res, true) : rdsHandler(req, res);
  // 운영자 전용: 토큰이 없으면 내용 없이 거절 (CDN에도 남기지 않음)
  if (!reqIsOwner(req)) { res.setHeader("Cache-Control", "no-store"); return res.status(401).json({ ok: false, reason: "OWNER_ONLY" }); }
  if (req.query.op === "ai") return aiHandler(req, res);
  if (req.query.op === "copy") return copyHandler(req, res);
  if (req.query.op === "claude") return claudeHandler(req, res);
  if (req.query.op === "kv") return kvHandler(req, res);
  if (req.query.op === "auto") return autoHandler(req, res, false);
  if (req.query.op === "wk") return wkHandler(req, res, false);   // v17.10 작업 상태 묻기 · 실행기 깨우기
  if (req.query.op === "follow") return followHandler(req, res, false);
  if (req.query.op === "guru") return guruHandler(req, res);   // v14.60 구루 발언 조사 · 메모 · AI 해석
  if (req.query.op === "verify") return verifyHandler(req, res);
  if (req.query.op === "kr") return krHandler(req, res);   // v12.71 국내 마감 자료(급등락 순위·업종, 외국인·기관 순매수, 지수 수급)
  if (req.query.op === "disc") return discHandler(req, res);   // v11.2 공시·구루 수동 수집 (운영자) — 크론과 같은 수집기를 시간 넉넉히
  if (req.query.op === "lib") return libHandler(req, res);
  if (req.query.op === "archive") return archiveHandler(req, res);   // v12.5 분석 자산(아카이브) — AI 답변·앱 데이터 스냅샷을 서버(Redis)에 쌓아 다음 분석에 재사용   // v10.7 AI 보관함 (배경·스타일·구성·아이콘) — 서버(Redis) 저장   // v9.5 대표 카드 문구 (OpenAI) — 새 함수 파일을 만들 수 없어(무료 12개 한도) 여기에 붙임
  const proto = req.headers["x-forwarded-proto"] || "https";
  const origin = proto + "://" + req.headers.host;
  const d = await buildDaily(origin);
  res.setHeader("Cache-Control", d.ok ? "private, max-age=600" : "no-store");   // 운영자 전용이라 공용 캐시엔 두지 않음
  return res.status(200).json(d);
}

/* ---------- v10.7 AI 보관함: 배경 · 스타일 · 구성 프리셋 · 아이콘 ----------
   sm:lib:idx      목록(gzip JSON) [{id, kind, name, tags:{ctx,k,tpl,mk,words}, at, size, fav, uses, def}]
   sm:lib:img:<id> 이미지 data URL (JPEG/PNG, 클라이언트가 줄여서 보냄 · 최대 900KB)
   sm:lib:dat:<id> 구성·설명 JSON (최대 20KB)
   한도: 즐겨찾기 아닌 항목 LIB_MAX(기본 300)개 · 이미지 합계 LIB_MB(기본 120MB) — 넘으면 오래되고 덜 쓴 것부터 지운다 */
/* ---------- v12.5 분석 자산(아카이브): 인덱스(요약) + 기록 본문. 운영자 전용 · gz 저장 · 최대 ARC_MAX건 ---------- */
const ARC = { idx: "sm:arc:idx", rec: "sm:arc:rec:" };
async function arcIdx(rc) { const t = await getJsonGzText(rc, ARC.idx); try { return t ? JSON.parse(t) : []; } catch (e) { return []; } }
async function arcPut(rc, arr) { await setJsonGz(rc, ARC.idx, arr); }
function arcSlim(r) {   // 인덱스에 두는 요약 (목록·검증·프롬프트 문맥용) — 본문(text)은 따로
  const p = r.p || {};
  return { id: r.id, at: r.at, kind: String(r.kind || "analyst").slice(0, 12), mod: String(r.mod || "").slice(0, 12), modName: String(r.modName || "").slice(0, 20), sym: r.sym ? String(r.sym).slice(0, 20) : null, name: String(r.name || "").slice(0, 40), scope: String(r.scope || "").slice(0, 10), title: String(r.title || "").slice(0, 80),
    p: { one: String(p.one || "").slice(0, 120), verdictSt: String(p.verdictSt || "").slice(0, 4), verdict: String(p.verdict || "").slice(0, 300), change: String(p.change || "").slice(0, 120), items: (Array.isArray(p.items) ? p.items : []).slice(0, 8).map((x) => ({ name: String(x.name || "").slice(0, 30), st: String(x.st || "").slice(0, 4), key: String(x.key || "").slice(0, 80), num: String(x.num || "").slice(0, 80) })), risks: (p.risks || []).slice(0, 4).map((x) => String(x).slice(0, 60)), watch: (p.watch || []).slice(0, 4).map((x) => String(x).slice(0, 60)) },
    snap: r.snap ? { price: typeof r.snap.price === "number" ? r.snap.price : null, key: r.snap.key && typeof r.snap.key === "object" ? Object.fromEntries(Object.entries(r.snap.key).slice(0, 24).map(([k, v]) => [String(k).slice(0, 24), typeof v === "number" ? v : String(v).slice(0, 40)])) : {}, rows: (Array.isArray(r.snap.rows) ? r.snap.rows : []).slice(0, 40).map((x) => [String(x[0] || "").slice(0, 40), String(x[1] || "").slice(0, 60)]) } : null,
    tags: (Array.isArray(r.tags) ? r.tags : []).slice(0, 8).map((x) => String(x).slice(0, 20)), note: String(r.note || "").slice(0, 200), size: (r.text ? String(r.text).length : 0) };
}
async function archiveHandler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const rc = redisConf(); if (!rc) return res.status(200).json({ ok: false, reason: "NO_REDIS" });
  try {
    if (req.method !== "POST") {
      if (req.query.id) { const id = String(req.query.id).replace(/[^\w-]/g, "").slice(0, 40); const t = await redisCmd(rc, ["GET", ARC.rec + id]); return res.status(200).json({ ok: true, id, text: t || "" }); }
      const idx = await arcIdx(rc); return res.status(200).json({ ok: true, items: idx, total: idx.length });
    }
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
    let idx = await arcIdx(rc); const max = +(process.env.ARC_MAX || 500);
    if (b.act === "save" || b.act === "import") {
      const recs = b.act === "import" ? (Array.isArray(b.items) ? b.items : []).slice(0, 200) : [b.rec || {}]; const saved = [];
      for (const r of recs) {
        if (!r || typeof r !== "object") continue;
        const id = (r.id && /^[\w-]{4,40}$/.test(String(r.id)) ? String(r.id) : Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
        const text = String(r.text || "").slice(0, 40000); if (!text.trim()) continue;
        const e = arcSlim(Object.assign({}, r, { id, at: typeof r.at === "number" ? r.at : Date.now() }));
        await redisCmd(rc, ["SET", ARC.rec + id, text]);
        idx = idx.filter((x) => x.id !== id); idx.unshift(e); saved.push(e);
      }
      idx.sort((a, b2) => b2.at - a.at);
      const removed = []; while (idx.length > max) { const r = idx.pop(); removed.push(r.id); }
      for (const r of removed) { await redisCmd(rc, ["DEL", ARC.rec + r]); }
      await arcPut(rc, idx);
      return res.status(200).json({ ok: true, items: saved, item: saved[0] || null, total: idx.length, removed: removed.length });
    }
    const id = String(b.id || "").replace(/[^\w-]/g, "").slice(0, 40), e = idx.find((x) => x.id === id);
    if (!e) return res.status(404).json({ ok: false, reason: "NOT_FOUND" });
    if (b.act === "del") { idx = idx.filter((x) => x.id !== id); await redisCmd(rc, ["DEL", ARC.rec + id]); await arcPut(rc, idx); return res.status(200).json({ ok: true, total: idx.length }); }
    if (b.act === "upd") { if (typeof b.note === "string") e.note = b.note.slice(0, 200); if (Array.isArray(b.tags)) e.tags = b.tags.slice(0, 8).map((x) => String(x).slice(0, 20)); if (b.p && typeof b.p === "object") e.p = arcSlim({ p: b.p }).p; await arcPut(rc, idx); return res.status(200).json({ ok: true, item: e }); }
    return res.status(400).json({ ok: false, reason: "BAD_ACT" });
  } catch (e) { return res.status(200).json({ ok: false, reason: "ERR", detail: String(e && e.message || e).slice(0, 200) }); }
}
const LIB = { idx: "sm:lib:idx", img: "sm:lib:img:", dat: "sm:lib:dat:" };
async function libIdx(rc) { const t = await getJsonGzText(rc, LIB.idx); try { return t ? JSON.parse(t) : []; } catch (e) { return []; } }
async function libPut(rc, arr) { await setJsonGz(rc, LIB.idx, arr); }
async function libHandler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const rc = redisConf(); if (!rc) return res.status(200).json({ ok: false, reason: "NO_REDIS" });
  try {
    if (req.method !== "POST") {
      if (req.query.id) {
        const id = String(req.query.id).replace(/[^\w-]/g, "").slice(0, 40);
        const [img, dat] = await Promise.all([redisCmd(rc, ["GET", LIB.img + id]), redisCmd(rc, ["GET", LIB.dat + id])]);
        let data = null; try { data = dat ? JSON.parse(dat) : null; } catch (e) {}
        return res.status(200).json({ ok: true, id, img: img || null, data });
      }
      const idx = await libIdx(rc);
      return res.status(200).json({ ok: true, items: idx, total: idx.length, bytes: idx.reduce((a, x) => a + (x.size || 0), 0) });
    }
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
    let idx = await libIdx(rc);
    if (b.act === "save") {
      const kind = ["bg", "style", "preset", "icon", "card"].indexOf(b.kind) >= 0 ? b.kind : null; if (!kind) return res.status(400).json({ ok: false, reason: "BAD_KIND" });
      const img = typeof b.img === "string" && /^data:image\/(png|jpe?g|webp);base64,/.test(b.img) ? b.img : null;
      if (img && img.length > 1200000) return res.status(400).json({ ok: false, reason: "TOO_BIG" });
      const data = b.data ? JSON.stringify(b.data).slice(0, 20000) : null;
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const t = b.tags || {}, tags = { ctx: String(t.ctx || "").slice(0, 60), k: String(t.k || "").slice(0, 20), tpl: String(t.tpl || "").slice(0, 20), mk: String(t.mk || "").slice(0, 10), words: (Array.isArray(t.words) ? t.words : []).slice(0, 12).map((w) => String(w).slice(0, 20)) };
      const e = { id, kind, name: String(b.name || "").slice(0, 60) || kind, tags, at: Date.now(), size: (img ? img.length : 0) + (data ? data.length : 0), fav: false, uses: 0, thumb: typeof b.thumb === "string" && b.thumb.length < 40000 && /^data:image\//.test(b.thumb) ? b.thumb : null };
      if (img) await redisCmd(rc, ["SET", LIB.img + id, img]);
      if (data) await redisCmd(rc, ["SET", LIB.dat + id, data]);
      idx.unshift(e);
      // 정리: 즐겨찾기·기본 아이콘은 지키고, 오래되고 덜 쓴 것부터
      const max = +(process.env.LIB_MAX || 300), maxB = (+(process.env.LIB_MB || 120)) * 1e6;
      const keep = (x) => x.fav || x.def;
      let total = idx.reduce((a, x) => a + (x.size || 0), 0), removed = [];
      const cand = idx.filter((x) => !keep(x) && x.id !== id).sort((a, b2) => (a.uses - b2.uses) || (a.at - b2.at));
      while ((idx.filter((x) => !keep(x)).length > max || total > maxB) && cand.length) { const r = cand.shift(); idx = idx.filter((x) => x.id !== r.id); total -= r.size || 0; removed.push(r.id); }
      for (const r of removed) { await redisCmd(rc, ["DEL", LIB.img + r, LIB.dat + r]); }
      await libPut(rc, idx);
      return res.status(200).json({ ok: true, item: e, removed: removed.length });
    }
    const id = String(b.id || "").replace(/[^\w-]/g, "").slice(0, 40), e = idx.find((x) => x.id === id);
    if (!e) return res.status(404).json({ ok: false, reason: "NOT_FOUND" });
    if (b.act === "del") { idx = idx.filter((x) => x.id !== id); await redisCmd(rc, ["DEL", LIB.img + id, LIB.dat + id]); await libPut(rc, idx); return res.status(200).json({ ok: true }); }
    if (b.act === "upd") {
      if (typeof b.name === "string") e.name = b.name.slice(0, 60);
      if (typeof b.fav === "boolean") e.fav = b.fav;
      if (typeof b.def === "boolean") { if (b.def) idx.forEach((x) => { if (x.kind === e.kind && x.tags.tpl === e.tags.tpl) x.def = false; }); e.def = b.def; }   // 양식별 기본(아이콘)은 하나만
      await libPut(rc, idx); return res.status(200).json({ ok: true, item: e });
    }
    if (b.act === "use") { e.uses = (e.uses || 0) + 1; e.last = Date.now(); await libPut(rc, idx); return res.status(200).json({ ok: true }); }
    return res.status(400).json({ ok: false, reason: "BAD_ACT" });
  } catch (err) { return res.status(200).json({ ok: false, reason: "ERROR", detail: String(err.message || err).slice(0, 200) }); }
}

/* v11.2 공시·구루 수동 수집: /api/channel?op=disc&run=1[&days=30]
   처음 한 번(지난 30일·투자자 전원) 또는 크론이 시간이 모자랐던 날 쓴다. 결과는 /api/snap?disc=1 · ?guru=1 로 공개 */
async function discHandler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.query.run !== "1") return res.status(400).json({ ok: false, reason: "run=1 필요" });
  const redis = redisConf(); if (!redis) return res.status(500).json({ ok: false, reason: "NO_REDIS" });
  const proto = req.headers["x-forwarded-proto"] || "https", origin = proto + "://" + req.headers.host;
  let pairs = []; try { pairs = (await loadTickerPairs(origin)).pairs; } catch (e) {}
  const days = Math.max(1, Math.min(90, parseInt(req.query.days, 10) || 30));
  // v11.2.2 한 번에 다 하지 않고 나눠서: part=dart|sec, 한 호출 약 45초 — 화면 버튼이 끝날 때까지 반복해서 부른다 (어디까지 했는지는 서버가 기억)
  const part = ["sec", "dart", "ipo", "macro"].indexOf(req.query.part) >= 0 ? req.query.part : "both";
  const ipoDays = Math.max(30, Math.min(1095, parseInt(req.query.ipodays, 10) || 730));   // v11.3 공모주 첫 수집: 지난 2년 (백테스트용)
  const out = await collectAll(redis, { pairs, part, manual: true, dartMs: 45000, secMs: 45000, ipoMs: 45000, macroMs: 45000, force: req.query.force === "1", ipoDays, maxUpdates: 4, backfillDays: days });
  return res.status(200).json({ ok: true, ...out });
}

/* v11.2.7 SEC는 Vercel 서버를 막는다 → GitHub Actions(scripts/sec13f.mjs)가 받아서 여기로 올린다
   POST /api/channel?op=guruput  · Authorization: Bearer <CRON_SECRET> · 본문 = { gurus:[...], log } */
async function guruPut(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false, reason: "POST만" });
  const sec = process.env.CRON_SECRET || "";
  if (!sec || (req.headers.authorization || "") !== "Bearer " + sec) return res.status(401).json({ ok: false, reason: "unauthorized" });
  const redis = redisConf(); if (!redis) return res.status(500).json({ ok: false, reason: "NO_REDIS" });
  let body = req.body; if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || !Array.isArray(body.gurus)) return res.status(400).json({ ok: false, reason: "gurus 배열 필요" });
  try { return res.status(200).json(await saveGurusFromUpload(redis, body)); }
  catch (e) { return res.status(500).json({ ok: false, reason: String(e.message).slice(0, 160) }); }
}
