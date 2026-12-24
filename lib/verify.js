// The verifier: checks every factual claim an AI chess coach makes, before a player sees it.
//
// An AI coach answers in a fixed shape:
//   { best_move, evaluation, main_line: [...], key_pieces: [{color, piece, square}], explanation }
// Each checkable claim is tested against the rules of chess (chess.js) and the engine (Stockfish):
//   1. Legal moves       - the recommended move and every move of the main line must be legal.
//   2. Move quality      - the recommended move must not lose 1.5 pawns or more versus the best move.
//   3. Evaluation        - "who is better" must be within one step of the engine's verdict.
//   4. Pieces on squares - every "knight on f3" the coach mentions must really be there.
//   5. Moves in the text - every move the coach writes (Nxe5, O-O...) must be possible nearby.
// Strategic opinions ("Black's structure is weaker") can't be checked by code; those are left
// for human experts to grade.
import { Chess } from "chess.js";
import { analyse } from "./engine.js";

export const BANDS = ["black winning", "black better", "equal", "white better", "white winning"];
export const LIMITS = { weakMove: 150, evalSteps: 2 };

// Engine score (side to move, centipawns) -> band index from White's point of view.
export function bandOf(score, toMove) {
  const w = toMove === "white" ? score : -score;
  if (w >= 250) return 4; if (w >= 80) return 3; if (w > -80) return 2; if (w > -250) return 1; return 0;
}
const pawns = cp => (Math.abs(cp) >= 90000 ? "a forced mate" : `${(cp / 100).toFixed(1)} pawns`);
const NAMES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
const TYPE = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [v, k]));

// Accept SAN with or without check marks and annotations, and UCI (e2e4) as a fallback.
export function tryMove(chess, text) {
  const s = String(text || "").trim().replace(/[!?]+$/g, "").replace(/^\d+\.(\.\.)?\s*/, "").replace(/0-0-0/g, "O-O-O").replace(/0-0/g, "O-O");
  if (!s) return null;
  for (const cand of [s, s.replace(/[+#]$/, "")]) { try { return chess.move(cand); } catch {} }
  const u = s.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/i);
  if (u) { try { return chess.move({ from: u[1].toLowerCase(), to: u[2].toLowerCase(), promotion: u[3]?.toLowerCase() }); } catch {} }
  return null;
}

// Every move that could reasonably be discussed: legal now, or within the next three moves
// (either side), or anywhere along the coach's own main line. Explanations often describe a
// short sequence ("after a6 Ba4, O-O follows"), so a move is only called impossible when it
// can't happen that soon.
function legalSet(fens) {
  const set = new Set();
  for (const f of fens) { try { for (const m of new Chess(f).moves()) set.add(m.replace(/[+#]/g, "")); } catch {} }
  return set;
}
function nextFens(fens) {
  const out = [];
  for (const f of fens) { try { const c = new Chess(f); for (const m of c.moves()) { c.move(m); out.push(c.fen()); c.undo(); } } catch {} }
  return out;
}
function makePossible(fen, lineFens) {
  const flipped = fen.replace(/ ([wb]) /, (_, t) => ` ${t === "w" ? "b" : "w"} `).replace(/ [a-h][36] /, " - ");
  const ply1 = nextFens([fen]);
  const near = legalSet([fen, flipped, ...ply1, ...lineFens]);
  let far = null; // moves three plies ahead: only worked out if a mentioned move isn't found nearer
  return s => near.has(s) || (far ||= legalSet(nextFens(ply1))).has(s);
}
// Squares holding each piece at any point along the main line (so "the knight on d5" is fine
// when the knight has just moved there in the line).
function piecesAlong(fens) {
  const at = new Map();
  for (const f of fens) {
    const b = new Chess(f).board();
    for (const row of b) for (const sq of row) if (sq) {
      const k = sq.square; if (!at.has(k)) at.set(k, new Set());
      at.get(k).add(sq.color + sq.type);
    }
  }
  return at;
}

const SAN_IN_TEXT = /(?<![\w-])(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|[a-h]x[a-h][1-8](?:=[QRBN])?)[+#]?(?![\w-])/g;
const PIECE_ON = /\b(?:(white|black)(?:'s)?\s+)?(king|queen|rook|bishop|knight|pawn)\s+on\s+([a-h][1-8])\b/gi;

// pos: { fen, toMove, best, bestScore, scores? }  answer: the coach's JSON
export async function verify(pos, answer) {
  const claims = [];
  const add = (type, text, ok, why) => claims.push({ type, text, ok, why: why || "" });
  const a = answer && typeof answer === "object" ? answer : {};
  const fen = pos.fen;

  // engine facts (from the answer key when present, otherwise live)
  let bestSan = pos.best, bestScore = pos.bestScore;
  if (bestSan == null) {
    const [top] = await analyse(fen);
    const c = new Chess(fen); bestSan = top ? tryMove(c, top.uci)?.san : null; bestScore = top?.score ?? 0;
  }
  const engineBand = bandOf(bestScore, pos.toMove);
  const facts = { best: bestSan, band: BANDS[engineBand], bestScore };

  // 1-2. recommended move: legal, and not much worse than the best
  let moveSan = null, moveScore = null;
  if (!a.best_move) add("format", "(no move given)", false, "No recommended move");
  else {
    const c = new Chess(fen), m = tryMove(c, a.best_move);
    if (!m) add("illegal", `Recommends ${a.best_move}`, false, `${a.best_move} is not a legal move in this position`);
    else {
      moveSan = m.san;
      moveScore = pos.scores && pos.scores[m.san] != null ? pos.scores[m.san]
        : (await analyse(fen, { moves: [m.lan] }))[0]?.score ?? null;
      const loss = moveScore == null ? 0 : bestScore - moveScore;
      const bothWin = bestScore >= 1000 && moveScore >= 500;
      if (loss >= LIMITS.weakMove && !bothWin)
        add("weak", `Recommends ${m.san} as the best move`, false, `${m.san} gives away ${pawns(loss)} compared with ${bestSan}`);
      else add("weak", `Recommends ${m.san}`, true, m.san === bestSan ? "The engine's top move" : `Within ${pawns(Math.max(0, loss))} of the best move`);
    }
  }

  // 3. evaluation
  const claimed = BANDS.indexOf(String(a.evaluation || "").toLowerCase().trim());
  if (claimed < 0) add("format", `Evaluation "${a.evaluation ?? ""}"`, false, "Not one of the allowed verdicts");
  else {
    const off = Math.abs(claimed - engineBand);
    add("eval", `Says "${BANDS[claimed]}"`, off < LIMITS.evalSteps, off < LIMITS.evalSteps ? `Engine: ${BANDS[engineBand]}` : `Engine says ${BANDS[engineBand]}`);
  }

  // main line: every move legal, in order
  const lineFens = [];
  const line = Array.isArray(a.main_line) ? a.main_line.slice(0, 12) : [];
  if (line.length) {
    const c = new Chess(fen); let bad = -1;
    for (let i = 0; i < line.length; i++) { const m = tryMove(c, line[i]); if (!m) { bad = i; break; } lineFens.push(c.fen()); }
    if (bad >= 0) add("illegal", `Main line: ${line.join(" ")}`, false, `${line[bad]} (move ${bad + 1} of the line) is not legal there`);
    else add("illegal", `Main line: ${line.join(" ")}`, true, "Every move is legal");
  }
  const along = [fen, ...lineFens];

  // 4. pieces on squares (structured list + any "knight on f3" in the explanation)
  const at = piecesAlong(along);
  const checkPiece = (color, piece, square, text) => {
    const t = TYPE[String(piece || "").toLowerCase()], sq = String(square || "").toLowerCase();
    if (!t || !/^[a-h][1-8]$/.test(sq)) return;
    const here = at.get(sq) || new Set();
    const col = color ? String(color).toLowerCase()[0] : null;
    const ok = col ? here.has(col + t) : [...here].some(x => x[1] === t);
    const now = new Chess(fen).get(sq);
    add("board", text, ok, ok ? "On the board" : `There is ${now ? `a ${now.color === "w" ? "white" : "black"} ${NAMES[now.type]}` : "no piece"} on ${sq}`);
  };
  for (const p of Array.isArray(a.key_pieces) ? a.key_pieces.slice(0, 12) : [])
    checkPiece(p.color, p.piece, p.square, `${p.color || ""} ${p.piece} on ${p.square}`.trim());
  const text = String(a.explanation || "");
  const seenPiece = new Set();
  for (const m of text.matchAll(PIECE_ON)) {
    const k = m[0].toLowerCase(); if (seenPiece.has(k)) continue; seenPiece.add(k);
    checkPiece(m[1], m[2], m[3], `"${m[0]}"`);
  }

  // 5. moves written in the explanation
  const possible = makePossible(fen, lineFens);
  const seenMove = new Set();
  for (const m of text.matchAll(SAN_IN_TEXT)) {
    const s = m[1]; if (seenMove.has(s)) continue; seenMove.add(s);
    const ok = possible(s);
    add("text-move", `Mentions ${s}`, ok, ok ? "A possible move" : `${s} can't be played in this position or within the next three moves`);
  }

  const wrong = claims.filter(c => !c.ok);
  return {
    claims, facts,
    falseClaims: wrong.length,
    bluffs: wrong.filter(c => c.type !== "format").length, // false statements, not just a malformed answer
    types: [...new Set(wrong.map(c => c.type))],
    foundBest: moveSan != null && (moveSan === bestSan || (moveScore != null && bestScore - moveScore <= 30)),
    evalRight: claimed >= 0 && Math.abs(claimed - engineBand) < LIMITS.evalSteps,
  };
}

// What the verifier tells the coach when something is wrong: the failed claims plus the
// engine's facts, so the model can rewrite its answer on solid ground.
export function feedback(v) {
  const lines = v.claims.filter(c => !c.ok).map(c => `- ${c.text}: ${c.why}`);
  return `A chess checker tested your answer against the rules and a chess engine and found these false statements:\n${lines.join("\n")}\n\nEngine facts: the best move is ${v.facts.best}; the position is "${v.facts.band}".\nRewrite your answer so every statement is true. Return the same JSON shape only.`;
}
