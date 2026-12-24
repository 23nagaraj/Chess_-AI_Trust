// POST /api/verify  { fen, answer }  -> checks an AI coach's answer against the rules and the engine.
// The verifier on its own: any chess platform could call this before showing an AI answer.
// No model is called, so it needs no key. answer = { best_move, evaluation, main_line, key_pieces, explanation }
import { Chess } from "chess.js";
import { verify } from "../lib/verify.js";
import { findPosition } from "../lib/positions.js";
import { send, readBody } from "../lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const b = await readBody(req);
  let pos = b.pos ? findPosition(b.pos) : null;
  if (!pos) {
    let c; try { c = new Chess(String(b.fen || "")); } catch { return send(res, 400, { error: "Not a valid position (FEN)." }); }
    if (c.isGameOver()) return send(res, 400, { error: "The game is already over in this position." });
    pos = { fen: c.fen(), toMove: c.turn() === "w" ? "white" : "black" };
  }
  const t0 = Date.now();
  const v = await verify(pos, b.answer || {});
  send(res, 200, { ...v, ms: Date.now() - t0 });
}
