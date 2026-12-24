// Stockfish 19 (WebAssembly, single thread) wrapped as a simple async engine.
// Single thread + fixed depth + a fresh hash for every question = the same answer every time.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const DEPTH = Number(process.env.ENGINE_DEPTH || 14);
let sf = null, listener = null, queue = Promise.resolve();

// The engine's loader sets the global fetch to null when it starts in Node, which would break
// every AI model call made afterwards in the same server instance. Keep the real one and put it back.
const realFetch = globalThis.fetch;
const restoreFetch = () => { if (globalThis.fetch !== realFetch) globalThis.fetch = realFetch; };
function boot() {
  if (sf) return sf;
  sf = require("stockfish")("lite-single", line => listener && listener(String(line)));
  restoreFetch();
  return sf;
}
function send(cmd) { boot().processCommand(cmd); }
function until(test) {
  return new Promise(res => { listener = line => { if (test(line)) { listener = null; res(line); } }; });
}

// One question at a time: the engine is a single process.
function serial(fn) { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; }

let ready = null;
async function init() {
  if (!ready) ready = (async () => {
    const ok = until(l => l === "uciok"); send("uci"); await ok;
    send("setoption name Threads value 1"); send("setoption name Hash value 32");
    const rd = until(l => l === "readyok"); send("isready"); await rd;
    restoreFetch();
  })();
  return ready;
}

// Score of the position from the side to move, in centipawns (mate = ±100000 minus distance).
function parseScore(line) {
  const m = line.match(/score (cp|mate) (-?\d+)/);
  if (!m) return null;
  const v = Number(m[2]);
  return m[1] === "cp" ? v : (v > 0 ? 100000 - v : -100000 - v);
}

// Analyse a position. multipv > 1 returns several best moves with scores.
// Returns [{ uci, score, pv: [uci...] }], best first; score is for the side to move.
export function analyse(fen, { depth = DEPTH, multipv = 1, moves = null } = {}) {
  return serial(async () => {
    await init();
    send("ucinewgame"); send(`setoption name MultiPV value ${multipv}`);
    const rd = until(l => l === "readyok"); send("isready"); await rd;
    const lines = new Map();
    const done = new Promise(res => {
      listener = line => {
        if (line.startsWith("info") && line.includes(" pv ") && line.includes(`depth ${depth} `)) {
          const k = Number((line.match(/multipv (\d+)/) || [0, 1])[1]);
          const pv = line.split(" pv ")[1].trim().split(/\s+/);
          lines.set(k, { uci: pv[0], score: parseScore(line), pv });
        }
        if (line.startsWith("bestmove")) { listener = null; res(line); }
      };
    });
    send(`position fen ${fen}`);
    send(`go depth ${depth}${moves ? " searchmoves " + moves.join(" ") : ""}`);
    const bm = await done;
    restoreFetch();
    const out = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(x => x[1]);
    if (!out.length) { const u = bm.split(" ")[1]; if (u && u !== "(none)") out.push({ uci: u, score: null, pv: [u] }); }
    return out;
  });
}
export function quit() { if (sf) { sf.terminate?.(); sf = null; ready = null; } }
