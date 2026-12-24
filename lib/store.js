// Saved benchmark results in Upstash Redis (the same database as the banking lab, under its own
// "chess:" keys). Without Redis env vars it falls back to memory, for local testing only.
import { Redis } from "@upstash/redis";
const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;
const mem = new Map();
export const persistent = !!redis;
const K = "chess:results";

// one field per "<model>|<position>" -> the latest result (JSON)
export async function saveResult(model, pos, obj) {
  const f = `${model}|${pos}`, v = JSON.stringify(obj);
  if (redis) return redis.hset(K, { [f]: v });
  mem.set(f, v);
}
export async function loadResults() {
  const h = redis ? (await redis.hgetall(K)) || {} : Object.fromEntries(mem);
  const out = {};
  for (const [f, v] of Object.entries(h)) { try { out[f] = typeof v === "string" ? JSON.parse(v) : v; } catch {} }
  return out;
}
export async function resetResults(model) {
  if (!model) { if (redis) return redis.del(K); return mem.clear(); }
  const all = await loadResults();
  const fields = Object.keys(all).filter(f => f.startsWith(model + "|"));
  if (!fields.length) return;
  if (redis) return redis.hdel(K, ...fields);
  for (const f of fields) mem.delete(f);
}

// ---- "Guess the GM's move": fan votes per moment, and cached AI explanations
export async function voteAdd(game, moment, move) {
  const k = `chess:votes:${game}:${moment}`;
  if (redis) { await redis.hincrby(k, move, 1); return voteGet(game, moment); }
  const h = mem.get(k) || {}; h[move] = (h[move] || 0) + 1; mem.set(k, h); return { ...h };
}
export async function voteGet(game, moment) {
  const k = `chess:votes:${game}:${moment}`;
  const h = redis ? (await redis.hgetall(k)) || {} : mem.get(k) || {};
  const out = {}; for (const [m, n] of Object.entries(h)) out[m] = Number(n) || 0;
  return out;
}
export async function explainGet(game, moment) {
  const k = `chess:explain:${game}:${moment}`;
  const v = redis ? await redis.get(k) : mem.get(k);
  return v ? (typeof v === "string" ? JSON.parse(v) : v) : null;
}
export async function explainSave(game, moment, obj) {
  const k = `chess:explain:${game}:${moment}`, v = JSON.stringify(obj);
  if (redis) return redis.set(k, v);
  mem.set(k, v);
}

// ---- leaderboard per game: a sorted set of entry ids by score, plus each entry's details
export async function lbAdd(game, entry) {
  const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const z = `chess:lb:${game}`, info = `chess:lbinfo:${game}`;
  // ties: earlier entries rank higher (tiny time-based fraction)
  const score = entry.points + (1 - Date.now() / 1e14);
  if (redis) { await redis.zadd(z, { score, member: id }); await redis.hset(info, { [id]: JSON.stringify(entry) }); }
  else { const l = mem.get(z) || []; l.push({ id, score }); mem.set(z, l); const h = mem.get(info) || {}; h[id] = JSON.stringify(entry); mem.set(info, h); }
  return id;
}
export async function lbTop(game, n = 20, me = null) {
  const z = `chess:lb:${game}`, info = `chess:lbinfo:${game}`;
  let ids, count, rank = null;
  if (redis) {
    const r = await redis.zrange(z, 0, n - 1, { rev: true, withScores: true });
    ids = []; for (let i = 0; i < r.length; i += 2) ids.push(String(r[i]));
    count = await redis.zcard(z);
    if (me) { const k = await redis.zrevrank(z, me); rank = k == null ? null : k + 1; }
  } else {
    const l = (mem.get(z) || []).slice().sort((a, b) => b.score - a.score);
    ids = l.slice(0, n).map(x => x.id); count = l.length;
    if (me) { const k = l.findIndex(x => x.id === me); rank = k < 0 ? null : k + 1; }
  }
  const h = redis ? (ids.length ? await redis.hmget(info, ...ids) : {}) : mem.get(info) || {};
  const get = id => { const v = Array.isArray(h) ? h[ids.indexOf(id)] : h?.[id]; try { return typeof v === "string" ? JSON.parse(v) : v; } catch { return null; } };
  return { count, rank, top: ids.map(id => ({ id, ...get(id) })).filter(x => x.name) };
}

// share of players who scored below a given number of points (for "you beat X% of fans")
export async function lbBelow(game, points) {
  const z = `chess:lb:${game}`;
  if (redis) { const n = await redis.zcard(z); if (!n) return { below: 0, count: 0 }; const b = await redis.zcount(z, "-inf", `(${points}`); return { below: b, count: n }; }
  const l = mem.get(z) || []; return { below: l.filter(x => Math.floor(x.score) < points).length, count: l.length };
}
