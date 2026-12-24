// POST /api/guess-explain { game, moment } -> a short, verified explanation of the GM's actual move.
// Written once by an AI (GUESS_MODEL, default Claude Sonnet) from Stockfish's facts, checked by the
// verifier, then cached, so every later visitor gets the same answer at no cost.
import { findGame } from "../lib/games.js";
import { explainMove } from "../lib/coach.js";
import { findModel, findAnyModel } from "../lib/models.js";
import { explainGet, explainSave } from "../lib/store.js";
import { send, readBody } from "../lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const b = await readBody(req);
  const g = findGame(b.game), m = g?.moments.find(x => x.id === b.moment);
  if (!m) return send(res, 400, { error: "Unknown game or moment." });
  const cached = await explainGet(g.id, m.id);
  if (cached) return send(res, 200, { ...cached, cached: true });
  const mock = process.env.MOCK_PROVIDERS === "1";
  const model = mock ? findAnyModel("claude-sonnet") : findModel(process.env.GUESS_MODEL || "claude-sonnet");
  if (!model) return send(res, 503, { error: "No AI model is set up for explanations." });
  const mv = m.moves.find(x => x.san === m.played.san);
  const r = await explainMove(model, { fen: m.fen, toMove: m.toMove }, mv);
  if (!r.ok) return send(res, 502, { error: r.error });
  const out = { text: r.final.answer?.explanation || "", model: model.label, checked: r.final.claims.length,
    falseKept: r.final.falseClaims, caught: r.raw.claims.filter(c => !c.ok).map(c => ({ text: c.text, why: c.why })), repaired: r.repaired };
  if (!out.falseKept && out.text) await explainSave(g.id, m.id, out); // only a fully verified answer is kept
  send(res, 200, out);
}
