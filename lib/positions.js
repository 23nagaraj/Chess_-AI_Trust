// The benchmark's positions and engine answer keys (built by tools/gen-positions.mjs).
import { readFileSync } from "node:fs";
import { bandOf, BANDS } from "./verify.js";
const raw = JSON.parse(readFileSync(new URL("../data/positions.json", import.meta.url), "utf8"));
export const POSITIONS = raw.map(p => ({ ...p, lastMove: p.lastMove || p.mistake || null, band: BANDS[bandOf(p.bestScore, p.toMove)] }));
export const findPosition = id => POSITIONS.find(p => p.id === id) || null;
export const CATEGORIES = {
  tactical: "Tactical: one move is much stronger than the rest",
  punish: "Punish the mistake: the opponent just blundered",
  balanced: "Balanced: no clear advantage",
  winning: "One side is winning",
  endgame: "Endgame",
};
