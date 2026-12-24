// GET  /api/guess?game=dubov-vidit            -> the game, its moments and the fans' votes so far
// POST /api/guess { game, moment, move }      -> records one fan's guess, returns that moment's votes
// Public and free: no AI model is called. One guess per moment per browser is enforced on the page.
import { findGame, GAMES } from "../lib/games.js";
import { voteAdd, voteGet } from "../lib/store.js";
import { send, readBody } from "../lib/http.js";

export default async function handler(req, res) {
  if (req.method === "GET") {
    const url = new URL(req.url, "http://x");
    const g = findGame(url.searchParams.get("game") || Object.keys(GAMES)[0]);
    if (!g) return send(res, 404, { error: "Unknown game." });
    const votes = {};
    for (const m of g.moments) votes[m.id] = await voteGet(g.id, m.id);
    return send(res, 200, { ...g, votes, games: Object.values(GAMES).map(x => ({ id: x.id, white: x.white, black: x.black, event: x.event })) });
  }
  if (req.method !== "POST") return send(res, 405, { error: "Use GET or POST" });
  const b = await readBody(req);
  const g = findGame(b.game), m = g?.moments.find(x => x.id === b.moment);
  if (!m) return send(res, 400, { error: "Unknown game or moment." });
  const mv = m.moves.find(x => x.san === b.move);
  if (!mv) return send(res, 400, { error: "That move isn't legal here." });
  send(res, 200, { moment: m.id, votes: await voteAdd(g.id, m.id, mv.san) });
}
