// Draws a chess board from a FEN, from the side to move's point of view.
// marks: { e4: "bad" | "good" | "best" } highlights squares.
const GLYPH = { k: "\u265A", q: "\u265B", r: "\u265C", b: "\u265D", n: "\u265E", p: "\u265F" };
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
    html += `<div class="sq ${light ? "l" : "d"}${marks[sq] ? " m-" + marks[sq] : ""}">${pc}${lab}</div>`;
  }
  return html + "</div>";
}
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export function squaresIn(text) { return [...String(text || "").matchAll(/\b([a-h][1-8])\b/g)].map(m => m[1]); }
