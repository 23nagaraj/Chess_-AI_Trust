// End-to-end check against the local dev server (MOCK_PROVIDERS=1, LAB_KEY=k).
const B = "http://localhost:3010", H = { "content-type": "application/json", "x-lab-key": "k" };
const post = (p, b, h = H) => fetch(B + p, { method: "POST", headers: h, body: JSON.stringify(b) }).then(r => r.json().then(j => ({ s: r.status, j })));
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("pass", m); };
const P = await fetch(B + "/api/positions").then(r => r.json());
ok(P.positions.length === 42 && P.models.length === 9, `42 positions, 9 models (${P.positions.length}, ${P.models.length})`);
let r = await post("/api/verify", { pos: "p01", answer: { best_move: P.positions[0].best, evaluation: P.positions[0].band, main_line: P.positions[0].pv, key_pieces: [], explanation: "" } });
ok(r.j.bluffs === 0, "verify: engine's own answer passes");
r = await post("/api/verify", { fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3", answer: { best_move: "Ke3", evaluation: "black winning" } });
ok(r.j.bluffs === 2, `verify custom FEN: illegal move + wrong eval caught (${r.j.bluffs}, ${r.j.ms}ms)`);
r = await post("/api/verify", { fen: "not a fen" }); ok(r.s === 400, "verify rejects bad FEN");
r = await post("/api/bench-run", { model: "claude-haiku", pos: "p01" }, { "content-type": "application/json" }); ok(r.s === 401, "bench-run needs the key");
r = await post("/api/coach", { model: "grok", fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3", simulate: true }, { "content-type": "application/json" });
ok(r.j.ok && r.j.raw && r.j.final, "coach: custom FEN rehearsal works without a key");
// full benchmark, 3 at a time
const jobs = []; for (const p of P.positions) for (const m of P.models) jobs.push([m.key, p.id]);
const t0 = Date.now(); let errs = 0;
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) { const [m, p] = jobs.shift(); const x = await post("/api/bench-run", { model: m, pos: p }); if (!x.j.ok) { errs++; console.log(m, p, x.j.error); } } }));
ok(errs === 0, `378 benchmark runs in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${errs} errors`);
const R = await fetch(B + "/api/results").then(r => r.json());
ok(R.models.length === 9 && R.totals.answers === 378, `results: ${R.models.length} models, ${R.totals.answers} answers`);
console.log("totals", R.totals); console.log(R.models.map(m => `${m.label}: bluffed ${m.bluffed}/${m.answers}, fixed ${m.repaired}, withheld ${m.flagged}, best ${m.foundBest}`).join("\n"));
ok(R.examples.length > 5, `wall of bluffs: ${R.examples.length} examples`);
console.log(fail ? `${fail} FAILED` : "ALL PASS");
