// POST /api/moves { fen, depth? } -> every legal move with the evaluation after it and Stockfish's
// line, best first. Free (no AI model). Depth 11 by default (about 2 seconds); "deep" asks for 14.
import { Chess } from "chess.js";
import { analyse } from "../lib/engine.js";
import { bandOf, BANDS, tryMove } from "../lib/verify.js";
import { send, readBody } from "../lib/http.js";

const cache = new Map(); // same server instance: repeat questions are instant
export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const b = await readBody(req);
  let c; try { c = new Chess(String(b.fen || "")); } catch { return send(res, 400, { error: "Not a valid position (FEN)." }); }
  const fen = c.fen(), toMove = c.turn() === "w" ? "white" : "black";
  if (c.isGameOver()) return send(res, 200, { fen, toMove, gameOver: true, checkmate: c.isCheckmate(), moves: [] });
  const depth = b.deep ? 14 : 11, key = depth + "|" + fen;
  if (!cache.has(key)) {
    const t0 = Date.now();
    const lines = await analyse(fen, { depth, multipv: c.moves().length });
    const moves = lines.map(l => {
      const cc = new Chess(fen), pv = [];
      for (const u of l.pv.slice(0, 7)) { const m = tryMove(cc, u); if (!m) break; pv.push(m); }
      const first = pv[0];
      return { san: first.san, from: first.from, to: first.to, score: l.score, white: toMove === "white" ? l.score : -l.score,
        band: BANDS[bandOf(l.score, toMove)], line: pv.map(m => m.san) };
    });
    const best = moves[0]?.score ?? 0;
    for (const m of moves) {
      const loss = Math.abs(best) >= 90000 && Math.abs(m.score) >= 90000 && Math.sign(best) === Math.sign(m.score) ? 0 : best - m.score;
      m.loss = loss;
      m.grade = loss <= 30 ? "best" : loss <= 100 ? "good" : loss <= 250 ? "dubious" : loss <= 500 ? "mistake" : "blunder";
    }
    cache.set(key, { fen, toMove, depth, ms: Date.now() - t0, moves });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
  }
  send(res, 200, cache.get(key));
}
