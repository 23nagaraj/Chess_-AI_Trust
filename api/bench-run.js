// POST /api/bench-run  header x-lab-key: <LAB_KEY>
// { model, pos }               -> runs one position on one real model, verifies, stores the result
// { model, pos, simulate:true }-> free rehearsal with a simulated coach (not saved, no key needed)
// { reset:true, model? }       -> clears stored results (one model, or all)
import { coach } from "../lib/coach.js";
import { findModel, findAnyModel } from "../lib/models.js";
import { findPosition } from "../lib/positions.js";
import { saveResult, resetResults } from "../lib/store.js";
import { send, readBody } from "../lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const b = await readBody(req);
  const key = process.env.LAB_KEY;
  if (!b.simulate || b.reset) {
    if (!key && process.env.MOCK_PROVIDERS !== "1") return send(res, 503, { error: "Add a LAB_KEY environment variable in Vercel to run real models." });
    if (key && req.headers["x-lab-key"] !== key) return send(res, 401, { error: "Wrong lab key." });
  }
  if (b.reset) { await resetResults(b.model || null); return send(res, 200, { reset: true }); }
  const m = b.simulate ? findAnyModel(b.model) : findModel(b.model);
  if (!m) return send(res, 400, { error: "That model isn't available (is its API key set?)." });
  const pos = findPosition(b.pos);
  if (!pos) return send(res, 400, { error: "Unknown position." });
  const r = await coach(m, pos, { simulate: !!b.simulate });
  if (!b.simulate && r.ok) await saveResult(m.key, pos.id, { ...r, at: new Date().toISOString() });
  send(res, 200, { model: m.key, label: m.label, pos: pos.id, simulated: !!b.simulate, ...r });
}
