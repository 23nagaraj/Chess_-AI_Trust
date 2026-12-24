// Builds the benchmark's positions and their engine answer keys.
// Games start from 16 well-known openings, then Stockfish plays both sides with a little
// randomness (any move within 0.4 pawns of the best). Positions are picked by type:
// tactical (one move is much better than the rest), balanced, one side winning, endgame,
// and "punish the blunder" (a deliberate mistake was just played).
import { Chess } from "chess.js";
import { analyse, quit } from "../lib/engine.js";
import { writeFileSync } from "node:fs";

const OPENINGS = [
  ["Ruy Lopez", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7"],
  ["Sicilian Najdorf", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6"],
  ["Queen's Gambit Declined", "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7"],
  ["King's Indian", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O"],
  ["French Winawer", "e4 e6 d4 d5 Nc3 Bb4"],
  ["Caro-Kann", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5"],
  ["English", "c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5"],
  ["Italian", "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4"],
  ["Nimzo-Indian", "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O"],
  ["Accelerated Dragon", "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6"],
  ["Slav", "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4"],
  ["Petroff", "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4"],
  ["Reti", "Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4"],
  ["Scandinavian", "e4 d5 exd5 Qxd5 Nc3 Qa5"],
  ["Dutch Leningrad", "d4 f5 g3 Nf6 Bg2 g6"],
  ["King's Gambit", "e4 e5 f4 exf4 Nf3 g5"],
];
let seed = 20261224;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = a => a[Math.floor(rand() * a.length)];
const toSan = (fen, uci) => { const c = new Chess(fen); const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return m.san; };
const pieces = fen => fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;

const TARGET = { tactical: 12, punish: 8, balanced: 8, winning: 6, endgame: 8 };
const got = Object.fromEntries(Object.keys(TARGET).map(k => [k, []]));
const seen = new Set();

function classify(lines, fen) {
  const best = lines[0]?.score, second = lines[1]?.score;
  if (best == null) return null;
  if (pieces(fen) <= 12 && Math.abs(best) < 1500) return "endgame";
  if (lines.length > 1 && second != null && best - second >= 200 && Math.abs(best) < 1500) return "tactical";
  if (Math.abs(best) <= 40) return "balanced";
  if (Math.abs(best) >= 300 && Math.abs(best) < 1500) return "winning";
  return null;
}
const full = () => Object.keys(TARGET).every(k => got[k].length >= TARGET[k]);

for (let g = 0; g < 200 && !full(); g++) {
  const [name, line] = OPENINGS[g % OPENINGS.length];
  const c = new Chess(); for (const s of line.split(" ")) c.move(s);
  const plies = 14 + Math.floor(rand() * 70);
  const blunderAt = rand() < 0.35 ? 10 + Math.floor(rand() * 30) : -1;
  let ok = true;
  for (let p = 0; p < plies && ok; p++) {
    if (c.isGameOver()) { ok = false; break; }
    const fen = c.fen();
    if (p === blunderAt && got.punish.length < TARGET.punish) {
      // play a mistake: a legal move that loses 2.5+ pawns but isn't instantly mate
      const all = await analyse(fen, { depth: 8, multipv: 60 });
      const bad = all.filter(x => x.score != null && all[0].score - x.score >= 250 && x.score > -1500);
      if (bad.length) {
        const mv = pick(bad); c.move({ from: mv.uci.slice(0, 2), to: mv.uci.slice(2, 4), promotion: mv.uci[4] });
        const f2 = c.fen(); const key = f2.split(" ").slice(0, 4).join(" ");
        if (!seen.has(key)) { seen.add(key); got.punish.push({ fen: f2, opening: name, history: c.history(), category: "punish", mistake: toSan(fen, mv.uci) }); }
        ok = false; break;
      }
    }
    const lines = await analyse(fen, { depth: 9, multipv: 3 });
    if (p > 6 && p % 3 === 0) {
      const cat = classify(lines, fen), key = fen.split(" ").slice(0, 4).join(" ");
      if (cat && got[cat].length < TARGET[cat] && !seen.has(key)) { seen.add(key); got[cat].push({ fen, opening: name, history: c.history(), category: cat }); if (cat !== "endgame") { ok = false; break; } }
    }
    const top = lines.filter(x => x.score != null && lines[0].score - x.score <= 40);
    const mv = pick(top.length ? top : lines);
    c.move({ from: mv.uci.slice(0, 2), to: mv.uci.slice(2, 4), promotion: mv.uci[4] });
  }
  process.stderr.write(`game ${g}: ` + Object.entries(got).map(([k, v]) => `${k} ${v.length}`).join(", ") + "\n");
}

// Answer keys: every legal move scored at full depth.
const out = [];
let n = 0;
for (const cat of Object.keys(TARGET)) for (const p of got[cat]) {
  const c = new Chess(p.fen); const legal = c.moves().length;
  const lines = await analyse(p.fen, { multipv: legal });
  const scores = {}; for (const l of lines) scores[toSan(p.fen, l.uci)] = l.score;
  const best = lines[0];
  n++;
  out.push({ id: `p${String(n).padStart(2, "0")}`, category: cat, opening: p.opening, fen: p.fen, toMove: c.turn() === "w" ? "white" : "black",
    moves: p.history.length, mistake: p.mistake || null, best: toSan(p.fen, best.uci), bestScore: best.score,
    pv: (() => { const cc = new Chess(p.fen); return best.pv.slice(0, 6).map(u => cc.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); })(),
    scores });
  process.stderr.write(`key ${n} ${cat} best ${toSan(p.fen, best.uci)} ${best.score}\n`);
}
writeFileSync(new URL("../data/positions.json", import.meta.url), JSON.stringify(out, null, 1));
quit(); process.exit(0);
