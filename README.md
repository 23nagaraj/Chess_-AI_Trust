# Does your AI chess coach bluff?

A verifier and a benchmark for AI chess explanations.

Chess platforms are adding AI coaches that explain positions in plain language. Language models
also invent chess: illegal moves, pieces on the wrong squares, blunders sold as the best move.
This project checks every factual claim an AI coach makes against the rules of chess (chess.js)
and the Stockfish 19 engine, before a player sees it, and measures how often each AI lab's
models bluff with and without the verifier.

## What it does

- **Verifier** (`lib/verify.js`, `POST /api/verify`): five checks on any coach answer: legal moves,
  move quality (a "best" move may not give away 1.5+ pawns), evaluation (within one step of the
  engine on a five-step scale), pieces on squares, and moves written in the explanation.
- **Repair loop** (`lib/coach.js`): false claims plus the engine's facts go back to the same model
  once; anything still false is withheld from the player.
- **Benchmark**: 42 positions from 16 openings (tactical, punish-the-mistake, balanced, winning,
  endgame), new games played by Stockfish so no model has memorised them. Every legal move in
  every position is scored at depth 14 (`data/positions.json`, built by `tools/gen-positions.mjs`).
- **Models**: Anthropic, OpenAI, Google, xAI and NVIDIA Nemotron (open weights).
- **Pages**: `/` scoreboard and wall of bluffs; `/check.html` live demo with your own PGN or FEN.

## Deploy (Vercel)

1. New GitHub repo with these files; import it in Vercel (framework: Other).
2. Environment variables: `LAB_KEY` (a long phrase only you know), `KV_REST_API_URL` and
   `KV_REST_API_TOKEN` (connect the existing Upstash database), and an API key per lab you want:
   `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, and for Nemotron either
   `NVIDIA_API_KEY` (build.nvidia.com) or `OPENROUTER_API_KEY` (OpenRouter's free Nemotron endpoints).
3. Deploy, open the site, Owner controls, enter the lab key, Run benchmark.

## Local

    npm install
    npm run dev        # simulated coaches, http://localhost:3000
    npm test           # verifier unit tests
    node test/e2e.mjs  # full run against a dev server on port 3010

## Limits

Strategic opinions ("Black's structure is weaker") can't be checked by code; a grandmaster
review panel is the planned next phase. Depth-14 answer keys are strong but not perfect;
tolerances keep small engine differences from counting as bluffs.

Stockfish (GPLv3) runs as a separate engine via the `stockfish` npm package. chess.js is BSD-2.
