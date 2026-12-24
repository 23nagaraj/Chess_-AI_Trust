// GET /api/positions -> the benchmark positions with their engine answer keys (public: the
// benchmark is meant to be checked by anyone)
import { POSITIONS, CATEGORIES } from "../lib/positions.js";
import { enabledModels, publicModel, MODELS } from "../lib/models.js";
import { send } from "../lib/http.js";
export default function handler(req, res) {
  send(res, 200, {
    categories: CATEGORIES,
    models: MODELS.map(publicModel), available: enabledModels().map(m => m.key),
    positions: POSITIONS.map(p => ({ id: p.id, category: p.category, opening: p.opening, fen: p.fen, toMove: p.toMove, lastMove: p.lastMove, mistake: p.mistake, best: p.best, bestScore: p.bestScore, band: p.band, pv: p.pv })),
  });
}
