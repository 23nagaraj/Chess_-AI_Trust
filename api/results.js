// GET /api/results -> the benchmark scoreboard, built from stored runs.
//   bluff = the coach's first answer made at least one false, checkable statement
//   with the verifier: false statements are sent back for repair; any still false are withheld
import { loadResults, persistent } from "../lib/store.js";
import { POSITIONS, findPosition } from "../lib/positions.js";
import { MODELS, enabledModels } from "../lib/models.js";
import { send } from "../lib/http.js";

const TYPES = { illegal: "Illegal move", weak: "Bad move sold as best", eval: "Wrong evaluation", board: "Piece not on that square", "text-move": "Impossible move in the text" };

export default async function handler(req, res) {
  const all = await loadResults();
  const by = {};
  for (const [f, r] of Object.entries(all)) { const [m, p] = f.split("|"); (by[m] ||= {})[p] = r; }

  const models = [], examples = [];
  const tot = { answers: 0, bluffed: 0, claims: 0, falseClaims: 0, repaired: 0, flagged: 0 };
  for (const m of MODELS) {
    const rows = Object.entries(by[m.key] || {}).filter(([p]) => findPosition(p));
    if (!rows.length) continue;
    const ok = rows.filter(([, r]) => r.ok), n = ok.length;
    const s = { key: m.key, label: m.label, lab: m.lab, open: !!m.open, done: rows.length, errors: rows.length - n, answers: n,
      bluffed: 0, foundBest: 0, evalRight: 0, repaired: 0, flagged: 0, claims: 0, falseClaims: 0, types: {}, cost: 0, priced: !!m.price, latency: 0 };
    for (const [p, r] of ok) {
      const raw = r.raw;
      s.claims += raw.claims?.length || 0; s.falseClaims += raw.bluffs || 0;
      if (raw.bluffs > 0) {
        s.bluffed++;
        for (const t of raw.types || []) if (TYPES[t]) s.types[t] = (s.types[t] || 0) + 1;
        if (r.repaired) s.repaired++;
        const bad = (raw.claims || []).filter(c => !c.ok && c.type !== "format");
        examples.push({ model: m.label, lab: m.lab, pos: p, claim: bad[0]?.text, why: bad[0]?.why, type: bad[0]?.type, more: bad.length - 1, repaired: !!r.repaired });
      }
      if (r.flagged) s.flagged++;
      if (raw.foundBest) s.foundBest++;
      if (raw.evalRight) s.evalRight++;
      s.cost += r.costUsd || 0; s.latency += r.latency || 0;
    }
    s.costPer1000 = n && s.priced ? +(s.cost / n * 1000).toFixed(2) : null;
    s.avgLatency = n ? +(s.latency / n).toFixed(1) : null;
    delete s.cost; delete s.latency;
    models.push(s);
    tot.answers += n; tot.bluffed += s.bluffed; tot.claims += s.claims; tot.falseClaims += s.falseClaims; tot.repaired += s.repaired; tot.flagged += s.flagged;
  }
  models.sort((a, b) => (a.bluffed / (a.answers || 1)) - (b.bluffed / (b.answers || 1)));

  // a spread of examples: different models and kinds of mistake first
  const pickd = [], seen = new Set();
  for (const pass of [0, 1]) for (const e of examples) {
    const k = pass ? e.model + e.pos : e.model + e.type;
    if (pickd.length >= 12 || seen.has(k) || pickd.includes(e)) continue;
    seen.add(k); pickd.push(e);
  }
  for (const e of pickd) { const p = findPosition(e.pos); e.fen = p.fen; e.toMove = p.toMove; e.best = p.best; e.bestScore = p.bestScore; e.band = p.band; e.pv = p.pv; e.category = p.category; }

  // one status per model per position, for the positions grid: c = clean, b = bluffed, e = call failed
  const grid = {};
  for (const [mk, rows] of Object.entries(by)) for (const [p, r] of Object.entries(rows)) {
    if (!findPosition(p)) continue;
    (grid[p] ||= {})[mk] = !r.ok ? "e" : r.raw?.bluffs > 0 ? "b" : "c";
  }
  const order = MODELS.map(m => ({ key: m.key, label: m.label, lab: m.lab }));
  send(res, 200, { persistent, grid, order, positions: POSITIONS.length, available: enabledModels().map(m => m.key), totals: tot, models, examples: pickd, types: TYPES });
}
