// Builds a "Guess the GM's move" game: picks moments, scores every legal move at depth 14.
// node tools/build-guess.mjs <pgn> <id> <side w|b> <moveNumbers,comma,separated>
import { Chess } from "chess.js";
import { readFileSync, writeFileSync } from "node:fs";
import { analyse, quit } from "../lib/engine.js";
import { bandOf, BANDS } from "../lib/verify.js";
const [pgnPath, id, side, list] = process.argv.slice(2);
const pgn = readFileSync(pgnPath, "utf8");
const tag = k => (pgn.match(new RegExp(`\\[${k} "([^"]*)"\\]`)) || [])[1] || "";
const g = new Chess(); g.loadPgn(pgn);
const h = g.history({ verbose: true });
const clocks = [...pgn.matchAll(/%clk\s+(\d+):(\d+):(\d+)/g)].map(m => +m[1] * 3600 + +m[2] * 60 + +m[3]);
const pick = new Set(list.split(",").map(Number));
const moments = [];
for (let i = 0; i < h.length; i++) {
  const m = h[i], no = Math.ceil((i + 1) / 2);
  if (m.color !== side || !pick.has(no)) continue;
  const fen = m.before, c = new Chess(fen), toMove = c.turn() === "w" ? "white" : "black";
  const lines = await analyse(fen, { depth: 14, multipv: c.moves().length });
  const moves = lines.map(l => {
    const cc = new Chess(fen), line = [];
    for (const u of l.pv.slice(0, 6)) { try { line.push(cc.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })); } catch { break; } }
    return { san: line[0].san, from: line[0].from, to: line[0].to, score: l.score, white: toMove === "white" ? l.score : -l.score, band: BANDS[bandOf(l.score, toMove)], line: line.map(x => x.san) };
  });
  const best = moves[0].score;
  for (const x of moves) { const loss = best - x.score; x.loss = loss; x.grade = loss <= 30 ? "best" : loss <= 100 ? "good" : loss <= 250 ? "dubious" : loss <= 500 ? "mistake" : "blunder"; }
  const prev = h[i - 1];
  moments.push({ id: `m${no}`, moveNo: no, ply: i, fen, toMove,
    prev: prev ? { san: prev.san, from: prev.from, to: prev.to, no: Math.ceil(i / 2), side: prev.color } : null,
    played: { san: m.san, from: m.from, to: m.to },
    clockLeft: clocks[i] ?? null, timeSpent: clocks[i - 2] != null && clocks[i] != null ? clocks[i - 2] - clocks[i] : null,
    moves });
  process.stderr.write(`${no}... ${m.san}: rank ${moves.findIndex(x => x.san === m.san) + 1}/${moves.length}, best ${moves[0].san}, clock ${clocks[i]}s, spent ${clocks[i - 2] - clocks[i]}s\n`);
}
const game = { id, event: tag("Event"), date: tag("Date"), round: tag("Round"), white: tag("White"), black: tag("Black"), whiteElo: tag("WhiteElo"), blackElo: tag("BlackElo"), result: tag("Result"),
  guessSide: side === "w" ? "white" : "black", player: (side === "w" ? tag("White") : tag("Black")), timeControl: tag("TimeControl"), moves: h.map(x => x.san), moments };
writeFileSync(`data/games/${id}.json`, JSON.stringify(game));
console.log("moments:", moments.length); quit(); process.exit(0);
