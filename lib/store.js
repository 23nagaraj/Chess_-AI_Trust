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
