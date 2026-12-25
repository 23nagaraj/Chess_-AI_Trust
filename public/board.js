// Draws a chess board from a FEN, from the side to move's point of view.
// marks: { e4: "bad" | "good" | "best" } highlights squares.
// \uFE0E asks for the plain-text form: without it iPhones draw the pawn as a black emoji,
// ignoring the colour, so White's pawns would look black.
const GLYPH = { k: "\u265A\uFE0E", q: "\u265B\uFE0E", r: "\u265C\uFE0E", b: "\u265D\uFE0E", n: "\u265E\uFE0E", p: "\u265F\uFE0E" };
const NAME = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
export function boardHTML(fen, { marks = {}, flip = null, coords = true } = {}) {
  const [place, turn] = fen.split(" ");
  const rows = place.split("/").map(r => r.replace(/\d/g, d => ".".repeat(+d)).split(""));
  const black = flip ?? turn === "b";
  let html = `<div class="board${black ? " flip" : ""}" role="img" aria-label="Chess position, ${turn === "w" ? "White" : "Black"} to move">`;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const r = black ? 7 - i : i, f = black ? 7 - j : j;
    const sq = "abcdefgh"[f] + (8 - r), ch = rows[r][f], light = (r + f) % 2 === 0;
    const pc = ch !== "." ? `<span class="pc ${ch === ch.toUpperCase() ? "w" : "b"}" title="${ch === ch.toUpperCase() ? "white" : "black"} ${NAME[ch.toLowerCase()]}">${GLYPH[ch.toLowerCase()]}</span>` : "";
    const lab = coords ? (j === 0 ? `<i class="rk">${8 - r}</i>` : "") + (i === 7 ? `<i class="fl">${"abcdefgh"[f]}</i>` : "") : "";
    html += `<div class="sq ${light ? "l" : "d"}${marks[sq] ? " m-" + marks[sq] : ""}" data-sq="${sq}">${pc}${lab}</div>`;
  }
  return html + "</div>";
}
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export function squaresIn(text) { return [...String(text || "").matchAll(/\b([a-h][1-8])\b/g)].map(m => m[1]); }

// ---- evaluation bar and material, from White's point of view
// score: centipawns for the side to move (as Stockfish reports it)
export function whiteScore(score, toMove) { return toMove === "white" ? score : -score; }
export function evalText(w) {
  if (Math.abs(w) >= 90000) return (w > 0 ? "White" : "Black") + " mates";
  const p = w / 100; return (p > 0 ? "+" : p < 0 ? "−" : "") + Math.abs(p).toFixed(1);
}
export function evalBarHTML(score, toMove, flip) {
  const w = whiteScore(score, toMove);
  const share = Math.abs(w) >= 90000 ? (w > 0 ? 1 : 0) : 1 / (1 + Math.exp(-w / 250)); // White's share of the bar
  const pct = Math.round(share * 1000) / 10;
  return `<div class="evalbar${flip ? " flip" : ""}" role="img" aria-label="Engine evaluation ${evalText(w)} for White"><i style="height:${pct}%"></i><b>${evalText(w)}</b></div>`;
}
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 }, PNAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen" };
export function material(fen) {
  const count = { w: {}, b: {} };
  for (const ch of fen.split(" ")[0]) if (/[pnbrqPNBRQ]/.test(ch)) { const side = ch === ch.toUpperCase() ? "w" : "b", t = ch.toLowerCase(); count[side][t] = (count[side][t] || 0) + 1; }
  const tot = s => Object.entries(count[s]).reduce((a, [t, n]) => a + VALUE[t] * n, 0);
  const diff = tot("w") - tot("b");
  const extra = [];
  for (const t of ["q", "r", "b", "n", "p"]) { const d = (count.w[t] || 0) - (count.b[t] || 0); if (d) extra.push(`${d > 0 ? "White" : "Black"} has ${Math.abs(d)} more ${PNAME[t]}${Math.abs(d) > 1 ? "s" : ""}`); }
  return { diff, text: diff === 0 ? (extra.length ? `Material is level in points (${extra.join("; ")})` : "Material is level") : `${diff > 0 ? "White" : "Black"} is ${Math.abs(diff)} point${Math.abs(diff) > 1 ? "s" : ""} of material up (${extra.join("; ")})` };
}

// ---- arrows drawn over a board. arrows: [{ from: "e2", to: "e4", color, width }]
export function arrowsSVG(arrows, flip) {
  const xy = sq => { let f = "abcdefgh".indexOf(sq[0]), r = 8 - +sq[1]; if (flip) { f = 7 - f; r = 7 - r; } return [f + 0.5, r + 0.5]; };
  const body = arrows.map(a => {
    const [x1, y1] = xy(a.from), [x2, y2] = xy(a.to), dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const w = a.width || 0.16, hx = x2 - ux * 0.38, hy = y2 - uy * 0.38;
    return `<g opacity="${a.opacity ?? 0.85}"><line x1="${x1 + ux * 0.2}" y1="${y1 + uy * 0.2}" x2="${hx}" y2="${hy}" stroke="${a.color}" stroke-width="${w}" stroke-linecap="round"/>
      <polygon points="${x2},${y2} ${hx - uy * w * 2.2},${hy + ux * w * 2.2} ${hx + uy * w * 2.2},${hy - ux * w * 2.2}" fill="${a.color}"/></g>`;
  }).join("");
  return `<svg class="arrows" viewBox="0 0 8 8" aria-hidden="true">${body}</svg>`;
}
export const GRADE = { best: "#1f9d55", good: "#7cc242", dubious: "#e6b800", mistake: "#f08c1a", blunder: "#d6123c" };
export const GRADE_LABEL = { best: "Best", good: "Good", dubious: "Dubious", mistake: "Mistake", blunder: "Blunder" };
