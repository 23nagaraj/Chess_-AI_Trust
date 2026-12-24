// GET  /api/leaderboard?game=dubov-vidit[&me=<entry id>] -> top 20, number of players, your rank
// POST /api/leaderboard { game, name, answers: { m13: "Qc5", ... } } -> adds a player. The server
// works out the score from the guesses itself, so a score can't be made up.
import { findGame } from "../lib/games.js";
import { lbAdd, lbTop, lbBelow } from "../lib/store.js";
import { send, readBody } from "../lib/http.js";

const clean = s => String(s || "").replace(/[<>&"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 24);
export function scoreAnswers(g, answers = {}) {
  let points = 0, matched = 0, engine = 0, answered = 0;
  for (const m of g.moments) {
    const san = answers[m.id]; if (!san) continue;
    answered++; // "-" means the player skipped this moment: counts as answered, scores nothing
    const mv = m.moves.find(x => x.san === san); if (!mv) continue;
    if (san === m.played.san) { points += 3; matched++; } else if (mv.grade === "best") points += 2; else if (mv.grade === "good") points += 1;
    if (san === m.moves[0].san) engine++;
  }
  return { points, matched, engine, answered, of: g.moments.length };
}
export default async function handler(req, res) {
  if (req.method === "GET") {
    const u = new URL(req.url, "http://x"), g = findGame(u.searchParams.get("game"));
    if (!g) return send(res, 404, { error: "Unknown game." });
    const pts = u.searchParams.get("points");
    const out = await lbTop(g.id, 20, u.searchParams.get("me"));
    if (pts != null) out.compare = await lbBelow(g.id, Number(pts));
    return send(res, 200, out);
  }
  if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST" });
  const b = await readBody(req), g = findGame(b.game);
  if (!g) return send(res, 400, { error: "Unknown game." });
  const name = clean(b.name);
  if (name.length < 2) return send(res, 400, { error: "Please enter a name of at least 2 characters." });
  const s = scoreAnswers(g, b.answers);
  if (s.answered < g.moments.length) return send(res, 400, { error: "Finish all the moments first." });
  const id = await lbAdd(g.id, { name, ...s, at: new Date().toISOString() });
  send(res, 200, { id, ...s, ...(await lbTop(g.id, 20, id)) });
}
