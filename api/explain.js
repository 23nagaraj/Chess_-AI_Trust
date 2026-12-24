// POST /api/explain  header x-lab-key: <LAB_KEY>
// { fen, move, model, simulate? } -> an AI explanation of one candidate move, grounded in Stockfish's
// evaluation and line for that move, verified claim by claim before it is shown. Not saved.
import { Chess } from "chess.js";
import { analyse } from "../lib/engine.js";
import { explainMove } from "../lib/coach.js";
import { findModel, findAnyModel } from "../lib/models.js";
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
  let c; try { c = new Chess(String(b.fen || "")); } catch { return send(res, 400, { error: "Not a valid position (FEN)." }); }
  const fen = c.fen(), toMove = c.turn() === "w" ? "white" : "black";
  const mv = tryMove(new Chess(fen), b.move);
  if (!mv) return send(res, 400, { error: "That move isn't legal here." });
  const [l] = await analyse(fen, { depth: 12, moves: [mv.lan] });
  const cc = new Chess(fen), line = [];
  for (const u of (l?.pv || [mv.lan]).slice(0, 6)) { const x = tryMove(cc, u); if (!x) break; line.push(x.san); }
  const facts = { san: mv.san, score: l?.score ?? 0, band: BANDS[bandOf(l?.score ?? 0, toMove)], line };
  const r = await explainMove(m, { fen, toMove }, facts, { simulate: !!b.simulate });
  send(res, 200, { model: m.key, label: m.label, lab: m.lab, move: mv.san, facts, ...r });
}
