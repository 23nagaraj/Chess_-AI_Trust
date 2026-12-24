// "Guess the GM's move" games, built by tools/build-guess.mjs (moments + every legal move scored).
import { readFileSync, readdirSync } from "node:fs";
const dir = new URL("../data/games/", import.meta.url);
export const GAMES = Object.fromEntries(readdirSync(dir).filter(f => f.endsWith(".json")).map(f => {
  const g = JSON.parse(readFileSync(new URL(f, dir), "utf8")); return [g.id, g];
}));
export const findGame = id => GAMES[id] || null;
