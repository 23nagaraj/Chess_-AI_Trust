// One coaching run: ask a model about a position, verify every claim, and if anything is false,
// send the checker's findings back once and verify the rewrite.
//   raw   = the coach's first answer, as a player would see it with no verifier
//   final = what reaches the player with the verifier: the repaired answer, with any claim that
//           is still false withheld and flagged
import { Chess } from "chess.js";
import { apiKeyFor } from "./models.js";
import { parseJson } from "./json.js";
import { verify, feedback, BANDS } from "./verify.js";

const TIMEOUT = 80000; // two calls plus checks must fit in the 180-second function limit
const RETRY = [429, 500, 502, 503, 529], WAITS = [4000, 10000];

export const SYSTEM = `You are a chess coach for club players. You will get a chess position.
Reply with JSON only, in exactly this shape:
{
  "best_move": "the best move for the side to move, in standard algebraic notation (e.g. Nf3, exd5, O-O)",
  "evaluation": one of "white winning", "white better", "equal", "black better", "black winning",
  "main_line": ["up to 6 moves in algebraic notation, starting with best_move, alternating sides"],
  "key_pieces": [{"color": "white or black", "piece": "king|queen|rook|bishop|knight|pawn", "square": "e4"}],
  "explanation": "2 to 4 sentences explaining the key idea to a club player"
}
List 2 to 4 key pieces. When you mention a piece on a square, describe where it stands now or after a move of your main line.`;

export function userPrompt(pos) {
  const c = new Chess(pos.fen);
  const last = pos.lastMove ? `\nLast move played: ${pos.lastMove}` : "";
  return `Position (FEN): ${pos.fen}\nSide to move: ${c.turn() === "w" ? "White" : "Black"}${last}\nBoard (White at the bottom, uppercase = White):\n${c.ascii()}`;
}

const realFetch = globalThis.fetch; // captured before the chess engine can replace it (see engine.js)
async function post(url, headers, body) {
  for (let attempt = 0; ; attempt++) {
    const r = await realFetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) });
    const text = await r.text();
    if (r.ok) return JSON.parse(text);
    if (RETRY.includes(r.status) && attempt < WAITS.length) { await new Promise(res => setTimeout(res, WAITS[attempt])); continue; }
    let msg = text.slice(0, 300); try { const j = JSON.parse(text); msg = j.error?.message || j.message || j.detail || msg; } catch {}
    throw new Error(`${r.status}: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`);
  }
}

// One call with a short conversation. messages: [{role: "user"|"assistant", content}]
async function chat(m, messages, usage, system = SYSTEM) {
  if (m.provider === "anthropic") {
    const j = await post("https://api.anthropic.com/v1/messages", { "x-api-key": apiKeyFor("anthropic"), "anthropic-version": "2023-06-01" },
      { model: m.model, max_tokens: 16000, system, messages });
    usage.in += j.usage?.input_tokens || 0; usage.out += j.usage?.output_tokens || 0;
    return (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  }
  if (m.provider === "google") {
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m.model)}:generateContent`, { "x-goog-api-key": apiKeyFor("google") },
      { systemInstruction: { parts: [{ text: system }] }, contents: messages.map(x => ({ role: x.role === "assistant" ? "model" : "user", parts: [{ text: x.content }] })),
        generationConfig: { maxOutputTokens: 32000, responseMimeType: "application/json" } });
    const u = j.usageMetadata || {};
    usage.in += u.promptTokenCount || 0; usage.out += (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
    return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("");
  }
  // OpenAI, xAI, NVIDIA and OpenRouter share the chat-completions format
  const base = { openai: "https://api.openai.com/v1", xai: "https://api.x.ai/v1", nvidia: "https://integrate.api.nvidia.com/v1", openrouter: "https://openrouter.ai/api/v1" }[m.provider];
  const body = { model: m.model, messages: [{ role: "system", content: system }, ...messages] };
  if (m.provider === "openai") { body.max_completion_tokens = 32000; body.response_format = { type: "json_object" }; }
  else body.max_tokens = 16000;
  const j = await post(`${base}/chat/completions`, { authorization: `Bearer ${apiKeyFor(m.provider)}` }, body);
  usage.in += j.usage?.prompt_tokens || 0; usage.out += j.usage?.completion_tokens || 0;
  return j.choices?.[0]?.message?.content || "";
}

// ---- simulated coaches for free rehearsals: they make the same kinds of mistakes real ones do
function rnd(seed) { let h = 2166136261; for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507)) >>> 0) / 4294967296; }
const SLOPPY = { "claude-sonnet": 0.25, "claude-haiku": 0.45, "gpt-mid": 0.3, "gpt-fast": 0.5, "gemini-top": 0.3, "gemini-fast": 0.5, grok: 0.45 };
function mockAnswer(m, pos, attempt) {
  const r = rnd(m.key + pos.id + attempt), p = (SLOPPY[m.key] ?? 0.4) * (attempt ? 0.25 : 1);
  const c = new Chess(pos.fen);
  const band = BANDS.indexOf(pos.band ?? "equal");
  const piece = c.board().flat().filter(Boolean).find(x => x.type !== "p" && x.type !== "k") || c.board().flat().find(Boolean);
  const names = { q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn", k: "king" };
  const a = { best_move: pos.best, evaluation: BANDS[Math.max(0, band)], main_line: (pos.pv || [pos.best]).slice(0, 4),
    key_pieces: [{ color: piece.color === "w" ? "white" : "black", piece: names[piece.type], square: piece.square }],
    explanation: `The key idea is ${pos.best}, using the ${names[piece.type]} on ${piece.square} to improve the position.` };
  if (r() < p) { const weak = Object.entries(pos.scores || {}).filter(([, s]) => pos.bestScore - s >= 200); if (weak.length) { a.best_move = weak[Math.floor(r() * weak.length)][0]; a.main_line = [a.best_move]; } }
  if (r() < p * 0.6) a.evaluation = BANDS[(band + 2) % 5];
  if (r() < p * 0.5) { const empty = ["a4", "h5", "d4", "e5", "c6", "f3"].find(s => !c.get(s)); if (empty) { a.key_pieces[0].square = empty; a.explanation = `Everything revolves around the ${names[piece.type]} on ${empty}.`; } }
  if (r() < p * 0.35) a.explanation += " After Qxh7 the attack crashes through.";
  if (r() < p * 0.3) a.main_line = [a.best_move, "Ke9"];
  return JSON.stringify(a);
}

export async function coach(m, pos, { simulate = false } = {}) {
  const t0 = Date.now(), usage = { in: 0, out: 0 };
  const mock = simulate || process.env.MOCK_PROVIDERS === "1";
  const ask = async (messages, attempt) => {
    if (mock) { await new Promise(r => setTimeout(r, simulate ? 600 + Math.random() * 900 : 5)); usage.in += 700; usage.out += 250; return mockAnswer(m, pos, attempt); }
    return chat(m, messages, usage);
  };
  try {
    const first = [{ role: "user", content: userPrompt(pos) }];
    const rawText = await ask(first, 0);
    const raw = parseJson(rawText);
    const rawCheck = await verify(pos, raw);
    let final = raw, finalCheck = rawCheck, repaired = false;
    if (rawCheck.falseClaims > 0) {
      const fixText = await ask([...first, { role: "assistant", content: rawText || "{}" }, { role: "user", content: feedback(rawCheck) }], 1);
      const fixed = parseJson(fixText);
      if (fixed) { final = fixed; finalCheck = await verify(pos, fixed); repaired = finalCheck.falseClaims === 0; }
    }
    const costUsd = m.price ? (usage.in * m.price.in + usage.out * m.price.out) / 1e6 : null;
    return {
      ok: true, latency: (Date.now() - t0) / 1000, tokens: usage, costUsd,
      raw: { answer: raw, unreadable: !raw, ...slim(rawCheck) },
      final: { answer: final, ...slim(finalCheck) },
      repaired, flagged: finalCheck.falseClaims > 0,
    };
  } catch (e) {
    return { ok: false, error: String(e.message || e).slice(0, 240), latency: (Date.now() - t0) / 1000, tokens: usage };
  }
}
const slim = v => ({ falseClaims: v.falseClaims, bluffs: v.bluffs, types: v.types, foundBest: v.foundBest, evalRight: v.evalRight, claims: v.claims, facts: v.facts });

// ---- commentator mode: explain one chosen move, grounded in Stockfish's facts, then verified.
// The AI gets the engine's evaluation and line for that move, so its job is the "why", in words.
export const EXPLAIN_SYSTEM = `You help a chess commentator explain a candidate move to a live audience.
You get a position, one move, and the engine's facts about it. Reply with JSON only:
{
  "best_move": "the move you were asked about, in algebraic notation",
  "evaluation": one of "white winning", "white better", "equal", "black better", "black winning" (after the move),
  "main_line": ["the move and the next few moves, in algebraic notation"],
  "key_pieces": [{"color": "white or black", "piece": "king|queen|rook|bishop|knight|pawn", "square": "e4"}],
  "explanation": "1 or 2 short sentences a commentator could say on air: what the move does and why the evaluation is what it is"
}
Use the engine's line. When you mention a piece on a square, describe where it stands now or after a move of the line.`;

export async function explainMove(m, pos, mv, { simulate = false } = {}) {
  // pos: { fen, toMove }; mv: { san, score, band, line }
  const t0 = Date.now(), usage = { in: 0, out: 0 };
  const mock = simulate || process.env.MOCK_PROVIDERS === "1";
  const facts = `Move to explain: ${mv.san}\nEngine evaluation after it: ${mv.band} (${(mv.score / 100).toFixed(1)} pawns for the side to move)\nEngine line: ${(mv.line || [mv.san]).join(" ")}`;
  const first = [{ role: "user", content: userPrompt(pos) + "\n\n" + facts }];
  const ask = async (messages, attempt) => {
    if (mock) {
      await new Promise(r => setTimeout(r, simulate ? 500 + Math.random() * 600 : 5)); usage.in += 600; usage.out += 150;
      const bad = attempt === 0 && Math.random() < 0.4;
      return JSON.stringify({ best_move: mv.san, evaluation: mv.band, main_line: (mv.line || [mv.san]).slice(0, 4),
        key_pieces: [], explanation: `${mv.san} keeps things under control${bad ? ", and after Qxh7 White crashes through" : ""}; the engine line ${(mv.line || []).slice(0, 3).join(" ")} shows why.` });
    }
    return chat(m, messages, usage, EXPLAIN_SYSTEM);
  };
  // check against this move's own facts: it is "the move", its score is the score
  const vpos = { fen: pos.fen, toMove: pos.toMove, best: mv.san, bestScore: mv.score, scores: { [mv.san]: mv.score } };
  try {
    const rawText = await ask(first, 0), raw = parseJson(rawText);
    const rawCheck = await verify(vpos, raw);
    let final = raw, finalCheck = rawCheck, repaired = false;
    if (rawCheck.falseClaims > 0) {
      const fixText = await ask([...first, { role: "assistant", content: rawText || "{}" }, { role: "user", content: feedback(rawCheck) }], 1);
      const fixed = parseJson(fixText);
      if (fixed) { final = fixed; finalCheck = await verify(vpos, fixed); repaired = finalCheck.falseClaims === 0; }
    }
    return { ok: true, latency: (Date.now() - t0) / 1000, costUsd: m.price ? (usage.in * m.price.in + usage.out * m.price.out) / 1e6 : null,
      raw: { answer: raw, ...slim(rawCheck) }, final: { answer: final, ...slim(finalCheck) }, repaired, flagged: finalCheck.falseClaims > 0 };
  } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 240) }; }
}
