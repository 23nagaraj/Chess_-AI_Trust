// Replaces endgames that came from the same game with endgames from different games (one per game).
import { Chess } from "chess.js";
import { analyse, quit } from "../lib/engine.js";
import { readFileSync, writeFileSync } from "node:fs";
const OPEN = [["Caro-Kann", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5"], ["English", "c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5"], ["Italian", "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4"], ["Slav", "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4"], ["Petroff", "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4"], ["Ruy Lopez", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7"]];
let seed = 777; const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const toSan = (fen, u) => new Chess(fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san;
const pieces = f => f.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;
const found = [];
for (let g = 0; g < 40 && found.length < 3; g++) {
  const [name, line] = OPEN[g % OPEN.length]; const c = new Chess(); for (const s of line.split(" ")) c.move(s);
  for (let p = 0; p < 160 && !c.isGameOver(); p++) {
    const fen = c.fen(); const lines = await analyse(fen, { depth: 8, multipv: 3 });
    if (pieces(fen) <= 12 && lines[0]?.score != null && Math.abs(lines[0].score) < 1500 && p % 2 === 0) { found.push({ fen, opening: name }); process.stderr.write(`endgame from game ${g}\n`); break; }
    const top = lines.filter(x => x.score != null && lines[0].score - x.score <= 40); const mv = (top.length ? top : lines)[Math.floor(rand() * (top.length || lines.length))];
    c.move({ from: mv.uci.slice(0, 2), to: mv.uci.slice(2, 4), promotion: mv.uci[4] });
  }
}
const all = JSON.parse(readFileSync("data/positions.json", "utf8"));
const replace = ["p38", "p39", "p40"];
for (let i = 0; i < found.length; i++) {
  const p = found[i], c = new Chess(p.fen); const lines = await analyse(p.fen, { multipv: c.moves().length });
  const scores = {}; for (const l of lines) scores[toSan(p.fen, l.uci)] = l.score;
  const cc = new Chess(p.fen); const pv = lines[0].pv.slice(0, 6).map(u => cc.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
  const idx = all.findIndex(x => x.id === replace[i]);
  all[idx] = { id: replace[i], category: "endgame", opening: p.opening, fen: p.fen, toMove: c.turn() === "w" ? "white" : "black", moves: 0, mistake: null, best: pv[0], bestScore: lines[0].score, pv, scores };
  process.stderr.write(`replaced ${replace[i]} best ${pv[0]} ${lines[0].score}\n`);
}
writeFileSync("data/positions.json", JSON.stringify(all, null, 1)); quit(); process.exit(0);
