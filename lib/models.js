// The AI coaches under test. A model appears only when its lab's API key is set.
// Model ids and prices change often: confirm each against the lab's model list and pricing page,
// and override an id with an environment variable (e.g. MODEL_GEMINI_TOP) without editing code.
// price: USD per million tokens {in, out}. NVIDIA's API is a free trial, so no price is shown.
const env = process.env;
export const MODELS = [
  { key: "claude-sonnet", lab: "Anthropic", label: "Claude Sonnet 5.5", provider: "anthropic", model: env.MODEL_CLAUDE_SONNET || "claude-sonnet-5-5", price: { in: 2, out: 10 } },
  { key: "claude-haiku", lab: "Anthropic", label: "Claude Haiku 5.5", provider: "anthropic", model: env.MODEL_CLAUDE_HAIKU || "claude-haiku-5-5", price: { in: 0.10, out: 0.50 } },
  { key: "gpt-mid", lab: "OpenAI", label: "GPT-6.2 Sol", provider: "openai", model: env.MODEL_GPT_MID || "gpt-6.2-sol", price: { in: 2, out: 10 } },
  { key: "gpt-fast", lab: "OpenAI", label: "GPT-6 Luna", provider: "openai", model: env.MODEL_GPT_FAST || "gpt-6-luna", price: { in: 0.10, out: 0.50 } },
  { key: "gemini-top", lab: "Google", label: "Gemini 4 Argon", provider: "google", model: env.MODEL_GEMINI_TOP || "gemini-4-argon", price: { in: 4, out: 20 } },
  { key: "gemini-fast", lab: "Google", label: "Gemini 3.8 Flash", provider: "google", model: env.MODEL_GEMINI_FAST || "gemini-3.8-flash", price: { in: 0.75, out: 3.75 } },
  { key: "grok", lab: "xAI", label: "Grok 4.3", provider: "xai", model: env.MODEL_GROK || "grok-4.3", price: { in: 1.25, out: 2.5 } },
  // NVIDIA's own free API when NVIDIA_API_KEY is set; otherwise OpenRouter's free endpoints
  // (OPENROUTER_API_KEY). Free endpoints have daily limits and log prompts: fine for synthetic positions.
  ...(env.NVIDIA_API_KEY || !env.OPENROUTER_API_KEY ? [
    { key: "nemotron-ultra", lab: "NVIDIA", label: "Nemotron 3 Ultra", provider: "nvidia", model: env.MODEL_NEMOTRON_ULTRA || "nvidia/nemotron-3-ultra-550b-a55b", price: null, open: true },
    { key: "nemotron-super", lab: "NVIDIA", label: "Nemotron 3 Super", provider: "nvidia", model: env.MODEL_NEMOTRON_SUPER || "nvidia/nemotron-3-super-120b-a12b", price: null, open: true },
  ] : [
    { key: "nemotron-ultra", lab: "NVIDIA", label: "Nemotron 3 Ultra", provider: "openrouter", model: env.MODEL_NEMOTRON_ULTRA || "nvidia/nemotron-3-ultra-550b-a55b:free", price: null, open: true },
    { key: "nemotron-super", lab: "NVIDIA", label: "Nemotron 3 Super", provider: "openrouter", model: env.MODEL_NEMOTRON_SUPER || "nvidia/nemotron-3-super-120b-a12b:free", price: null, open: true },
  ]),
];
try { const p = JSON.parse(env.PRICES_JSON || "{}"); for (const m of MODELS) if (p[m.key]) m.price = p[m.key]; } catch {}

const KEY_ENV = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", google: "GEMINI_API_KEY", xai: "XAI_API_KEY", nvidia: "NVIDIA_API_KEY", openrouter: "OPENROUTER_API_KEY" };
export const enabledModels = () => MODELS.filter(m => m.model && (env.MOCK_PROVIDERS === "1" || env[KEY_ENV[m.provider]]));
export const apiKeyFor = p => env[KEY_ENV[p]];
export const findModel = k => enabledModels().find(m => m.key === k) || null;
export const findAnyModel = k => MODELS.find(m => m.key === k) || null;
export const publicModel = m => ({ key: m.key, lab: m.lab, label: m.label, open: !!m.open, priced: !!m.price });
