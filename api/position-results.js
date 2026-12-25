// GET /api/position-results?pos=p01 -> every model's saved answer on one benchmark position,
// with each claim and the verifier's verdict, plus the engine's answer key
import { loadResults } from "../lib/store.js";
import { findPosition } from "../lib/positions.js";
import { MODELS } from "../lib/models.js";
import { send } from "../lib/http.js";

const pick = a => a && { best_move: a.best_move, evaluation: a.evaluation, main_line: a.main_line, explanation: a.explanation };
const claims = c => (c || []).filter(x => x.type !== "format" || !x.ok).map(x => ({ type: x.type, text: x.text, ok: x.ok, why: x.why }));

export default async function handler(req, res) {
  const id = new URL(req.url, "http://x").searchParams.get("pos");
  const p = findPosition(id);
  if (!p) return send(res, 404, { error: "Unknown position." });
  const all = await loadResults();
  const models = [];
  for (const m of MODELS) {
    const r = all[`${m.key}|${p.id}`];
    if (!r) continue;
    if (!r.ok) { models.push({ key: m.key, label: m.label, lab: m.lab, ok: false, error: r.error }); continue; }
    models.push({ key: m.key, label: m.label, lab: m.lab, ok: true, bluffs: r.raw?.bluffs || 0,
      foundBest: !!r.raw?.foundBest, evalRight: !!r.raw?.evalRight, repaired: !!r.repaired, flagged: !!r.flagged,
      answer: pick(r.raw?.answer), claims: claims(r.raw?.claims),
      fixed: r.raw?.bluffs > 0 ? { answer: pick(r.final?.answer), claims: claims(r.final?.claims) } : null });
  }
  send(res, 200, { pos: { id: p.id, opening: p.opening, category: p.category, fen: p.fen, toMove: p.toMove, lastMove: p.lastMove,
    best: p.best, bestScore: p.bestScore, band: p.band, pv: p.pv }, models });
}
