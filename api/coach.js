// POST /api/coach  header x-lab-key: <LAB_KEY>
// { model, pos | fen, simulate? } -> live demo: ask one coach, verify, repair. Not saved.
// Rehearsals (simulate) need no key; with a custom FEN the engine fills in the answer key first.
import { Chess } from "chess.js";
import { coach } from "../lib/coach.js";
import { analyse } from "../lib/engine.js";
import { findModel, findAnyModel } from "../lib/models.js";
import { findPosition } from "../lib/positions.js";
import { bandOf, BANDS, tryMove } from "../lib/verify.js";
import { send, readBody } from "../lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const b = await readBody(req);
  const key = process.env.LAB_KEY;
  if (!b.simulate) {
    if (!key && process.env.MOCK_PROVIDERS !== "1") return send(res, 503, { error: "Add a LAB_KEY environment variable in Vercel to run real models." });
    if (key && req.headers["x-lab-key"] !== key) return send(res, 401, { error: "Wrong lab key." });
  }
  const m = b.simulate ? findAnyModel(b.model) : findModel(b.model);
  if (!m) return send(res, 400, { error: "That model isn't available (is its API key set?)." });
  let pos = b.pos ? findPosition(b.pos) : null;
  if (!pos) {
    let c; try { c = new Chess(String(b.fen || "")); } catch { return send(res, 400, { error: "Not a valid position (FEN)." }); }
    if (c.isGameOver()) return send(res, 400, { error: "The game is already over in this position." });
    const fen = c.fen(), toMove = c.turn() === "w" ? "white" : "black";
    const [top] = await analyse(fen);
    const cc = new Chess(fen), pv = [];
    for (const u of top.pv.slice(0, 6)) { const mv = tryMove(cc, u); if (!mv) break; pv.push(mv.san); }
    pos = { id: "custom", fen, toMove, best: pv[0], bestScore: top.score, pv, band: BANDS[bandOf(top.score, toMove)] };
  }
  const r = await coach(m, pos, { simulate: !!b.simulate });
  send(res, 200, { model: m.key, label: m.label, lab: m.lab, pos: pos.id, fen: pos.fen, simulated: !!b.simulate, ...r });
}
