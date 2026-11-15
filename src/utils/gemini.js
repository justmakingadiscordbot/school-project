// thin client for the Google Generative Language API.
// Rotates across all available API keys and fallback models to distribute load.
// If one key is rate-limited (429) or a model is overloaded (503), automatically
// switches to the next key/model combination.
const config = require('../config');
const ApiError = require('./ApiError');

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// all available API keys — load is spread across them
const ALL_KEYS = config.ai.geminiKeys && config.ai.geminiKeys.length
  ? config.ai.geminiKeys
  : [config.ai.geminiKey].filter(Boolean);
let keyIndex = 0;

// Fallback chain: if the primary model is overloaded (503), these run instead.
const FALLBACKS = (process.env.GEMINI_FALLBACKS || 'gemini-3.1-flash-lite,gemini-3.8-flash')
  .split(',').map((m) => m.trim()).filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function raw(parts, { json = false, system } = {}) {
  if (!ALL_KEYS.length) {
    throw new ApiError(503, 'AI is not configured yet — GEMINI_API_KEY missing from .env');
  }

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: json ? 0.2 : 0.55,
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (system) {
    body.systemInstruction = { parts: [{ text: system }] };
  }

  // fallback models: primary first, then alternatives
  const models = [config.ai.geminiModel, ...FALLBACKS.filter((m) => m !== config.ai.geminiModel)];

  // build attempts: rotate keys across models — spreading load evenly
  const attempts = [];
  for (let k = 0; k < models.length; k++) {
    const keyIdx = (keyIndex + k) % ALL_KEYS.length;
    attempts.push({ key: ALL_KEYS[keyIdx], model: models[k], attemptNum: attempt_count(attempts) });
  }

  function attempt_count(a) { return a.length; }

  keyIndex++;

  let lastErr;
  for (let attempt = 0; attempt < attempts.length; attempt++) {
    const { key, model } = attempts[attempt];
    let res;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90_000);
      res = await fetch(`${API_BASE}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timer);
    } catch (err) {
      const aborted = err.name === 'AbortError';
      if (aborted && attempt < attempts.length - 1) {
        await sleep(1200);
        continue;
      }
      throw new ApiError(502, aborted ? 'Gemini took too long to answer — try again' : `Gemini API unreachable: ${err.message}`);
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      lastErr = new ApiError(res.status === 503 || res.status === 429 ? 503 : 502, `Gemini error: ${data?.error?.message || res.statusText}`);
      const busy = res.status === 503 || res.status === 429;
      if (busy && attempt < attempts.length - 1) {
        await sleep(1200);
        continue;
      }
      throw lastErr;
    }

    // Join only real answer parts (skip the model's private "thought" summaries)
    const text = (data?.candidates?.[0]?.content?.parts || [])
      .filter((p) => !p.thought && p.text)
      .map((p) => p.text)
      .join('')
      .trim();

    if (!text) {
      throw new ApiError(502, 'Gemini returned an empty response — try again');
    }
    return text;
  }

  throw lastErr || new ApiError(502, 'Gemini is busy — try again shortly');
}

// Convenience: JSON-mode call with tolerant parsing (strips code fences etc.)
async function generateJson(parts, opts = {}) {
  const text = await raw(parts, { ...opts, json: true });
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/[[{][\s\S]*[\]}]/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch { /* fall through */ }
    }
    throw new ApiError(502, 'Gemini returned malformed JSON — try again');
  }
}

module.exports = { generate: raw, generateJson };
