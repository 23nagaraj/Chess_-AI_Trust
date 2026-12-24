// POST /api/engine { fen } -> Stockfish's view of a position: score, verdict and main line.
// Free (no AI model is called). Used for the evaluation bar on positions you paste or load.
import { Chess } from "chess.js";
import { analyse } from "../lib/engine.js";
import { bandOf, BANDS, tryMove } from "../lib/verify.js";
import { send, readBody } from "../lib/http.js";
export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const b = await readBody(req);
  let c; try { c = new Chess(String(b.fen || "")); } catch { return send(res, 400, { error: "Not a valid position (FEN)." }); }
  if (c.isGameOver()) return send(res, 200, { gameOver: true, checkmate: c.isCheckmate(), toMove: c.turn() === "w" ? "white" : "black" });
  const fen = c.fen(), toMove = c.turn() === "w" ? "white" : "black";
  const [top] = await analyse(fen);
  const cc = new Chess(fen), pv = [];
  for (const u of top.pv.slice(0, 8)) { const m = tryMove(cc, u); if (!m) break; pv.push(m.san); }
  send(res, 200, { fen, toMove, best: pv[0], bestScore: top.score, pv, band: BANDS[bandOf(top.score, toMove)] });
}
