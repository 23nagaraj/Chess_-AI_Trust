// Scores every position of a PGN with the same engine settings as the lab, and lists the big swings.
import { Chess } from "chess.js";
import { readFileSync } from "node:fs";
import { analyse, quit } from "../lib/engine.js";
const pgn = readFileSync(process.argv[2], "utf8");
const g = new Chess(); g.loadPgn(pgn);
const moves = g.history({ verbose: true });
const w = (score, fen) => fen.split(" ")[1] === "w" ? score : -score;
let prev = null; const rows = [];
const fmt = v => Math.abs(v) >= 90000 ? (v > 0 ? "White mates" : "Black mates") : (v / 100 >= 0 ? "+" : "") + (v / 100).toFixed(2);
for (let i = 0; i <= moves.length; i++) {
  const fen = i ? moves[i - 1].after : moves[0].before;
  const c = new Chess(fen);
  let ev, best = "";
  if (c.isCheckmate()) ev = c.turn() === "w" ? -100000 : 100000;
  else { const [t] = await analyse(fen); ev = w(t.score, fen); const cc = new Chess(fen); best = cc.move({ from: t.uci.slice(0, 2), to: t.uci.slice(2, 4), promotion: t.uci[4] }).san; }
  const mv = i ? moves[i - 1] : null;
  const label = mv ? `${Math.ceil(i / 2)}${i % 2 ? "." : "..."} ${mv.san}` : "start";
  let swing = "";
  if (prev != null && mv) {
    const loss = mv.color === "w" ? prev.ev - ev : ev - prev.ev; // eval lost by the side that moved
    if (Math.abs(prev.ev) < 90000 && Math.abs(ev) < 90000 && loss >= 100) swing = `  <-- ${mv.color === "w" ? "White" : "Black"} loses ${(loss / 100).toFixed(1)} (engine preferred ${prev.best})`;
  }
  rows.push(`${label.padEnd(14)} eval ${fmt(ev).padStart(11)}${best ? "  next best: " + best : ""}${swing}`);
  prev = { ev, best };
}
console.log(rows.join("\n")); quit(); process.exit(0);
