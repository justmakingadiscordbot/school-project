// thin client for the Google Generative Language API.
// Rotates across all available API keys and fallback models to distribute load.
// If one key is rate-limited (429) or a model is overloaded (503), automatically
// switches to the next key/model combination.
//
// Speed first:
//  - Gemini 3 "thinks" before every answer, which is where most of the wait comes
//    from. These tasks are short structured answers, so we ask for the lowest
//    thinking budget.
//  - A model that answered 503/429 is remembered as unhealthy for a while, so the
//    next call goes straight to a model that works instead of waiting for the
//    overloaded one again.
//  - A slow request is "hedged": after a few seconds the next model is asked in
//    parallel and the first good answer wins (the other is cancelled).
//  - Identical prompts reuse the answer for two minutes and in-flight duplicates
//    share one request.
const crypto = require('crypto');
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

// A lite model for cheap short JSON jobs (report triage) — noticeably lower latency.
const FAST_MODEL = process.env.GEMINI_FAST_MODEL
  || FALLBACKS.find((m) => /lite/i.test(m))
  || 'gemini-3.1-flash-lite';

const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 45_000;
const HEDGE_MS = Number(process.env.GEMINI_HEDGE_MS) || 1200;
const MODEL_DOWN_MS = Number(process.env.GEMINI_MODEL_DOWN_MS) || 20_000;
// identical prompt → same answer, for two minutes: a retried publish, a student
// re-asking a question, or two admin tabs asking the same thing cost nothing.
const CACHE_TTL_MS = Number(process.env.GEMINI_CACHE_MS) || 120_000;
const CACHE_MAX = Number(process.env.GEMINI_CACHE_MAX) || 240;

// Gemini 3 takes a thinking LEVEL, 2.5 takes a token BUDGET. If the API rejects the
// field (or a future model renames it) we drop it once and remember that.
let thinkingSupported = true;
function thinkingFor(model) {
  if (!thinkingSupported) return null;
  if (/2\.5/i.test(model)) return { thinkingBudget: 0 };
  return { thinkingLevel: 'low' };
}

// models that recently answered 503/429 — asked last for a short while
const modelDownUntil = new Map();
function orderModels(models) {
  const now = Date.now();
  const healthy = [];
  const sick = [];
  for (const model of models) {
    if ((modelDownUntil.get(model) || 0) > now) sick.push(model);
    else healthy.push(model);
  }
  return healthy.concat(sick);
}

// ---------- answer cache + in-flight coalescing ----------
const answers = new Map();   // key → { at, text }
const inFlight = new Map();  // key → Promise<string>

function requestKey({ parts, system, json, maxOutputTokens, models }) {
  const h = crypto.createHash('sha1');
  h.update(JSON.stringify({ system: system || '', json, maxOutputTokens: maxOutputTokens || null, models }));
  for (const p of parts) {
    if (p.text) h.update('\u0000t:' + p.text);
    if (p.inline_data) h.update('\u0000i:' + p.inline_data.mime_type + ':' + p.inline_data.data);
  }
  return h.digest('hex');
}

function cached(key) {
  const hit = answers.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    answers.delete(key);
    return null;
  }
  return hit.text;
}

function remember(key, text) {
  answers.set(key, { at: Date.now(), text });
  if (answers.size > CACHE_MAX) {
    const oldest = answers.keys().next().value;
    if (oldest) answers.delete(oldest);
  }
}

async function raw(parts, { json = false, system, fast = false, maxOutputTokens, thinking } = {}) {
  if (!ALL_KEYS.length) {
    throw new ApiError(503, 'AI is not configured yet — GEMINI_API_KEY missing from .env');
  }

  const primary = config.ai.geminiModel;
  const models = fast
    ? [FAST_MODEL, primary, ...FALLBACKS.filter((m) => m !== primary && m !== FAST_MODEL)]
    : [primary, ...FALLBACKS.filter((m) => m !== primary)];

  const key = requestKey({ parts, system, json, maxOutputTokens, models });
  const hit = cached(key);
  if (hit) return hit;
  const pending = inFlight.get(key);
  if (pending) return pending;

  const job = send(parts, { json, system, maxOutputTokens, thinking, models })
    .then((text) => {
      remember(key, text);
      return text;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

// one model, one attempt. Retries once without thinkingConfig if the model says
// it does not know that field. Throws ApiError with .busy / .retryable hints.
async function attemptModel(combo, parts, generation, systemInstruction, thinking, signal) {
  for (let round = 0; round < 2; round++) {
    const generationConfig = { ...generation };
    const tc = thinking === false ? null : thinkingFor(combo.model);
    if (round === 0 && tc) generationConfig.thinkingConfig = tc;

    const body = { contents: [{ role: 'user', parts }], generationConfig };
    if (systemInstruction) body.systemInstruction = systemInstruction;

    const res = await fetch(`${API_BASE}/${combo.model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': combo.key },
      body: JSON.stringify(body),
      signal,
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const message = data?.error?.message || res.statusText;
      if (round === 0 && res.status === 400 && tc && /thinking|thought/i.test(String(message))) {
        thinkingSupported = false;
        continue; // same model, without the field
      }
      const err = new ApiError(
        res.status === 503 || res.status === 429 ? 503 : 502,
        `Gemini error: ${message}`
      );
      err.busy = res.status === 503 || res.status === 429 || res.status >= 500;
      throw err;
    }

    // the model may refuse to answer (safety block, empty prompt, quota)
    const block = data?.promptFeedback?.blockReason;
    if (block) throw new ApiError(422, `The AI could not read this content (${block}) — try a clearer photo`);

    // Join only real answer parts (skip the model's private "thought" summaries)
    const text = (data?.candidates?.[0]?.content?.parts || [])
      .filter((p) => !p.thought && p.text)
      .map((p) => p.text)
      .join('')
      .trim();

    if (text) return text;

    const reason = data?.candidates?.[0]?.finishReason;
    const err = new ApiError(502, reason === 'MAX_TOKENS'
      ? 'The AI answer was cut off — try again'
      : 'Gemini returned an empty response — try again');
    err.retryable = true;
    throw err;
  }

  throw new ApiError(502, 'Gemini is busy — try again shortly');
}

async function send(parts, { json, system, maxOutputTokens, thinking, models }) {
  const generation = {
    temperature: json ? 0.2 : 0.55,
    ...(json ? { responseMimeType: 'application/json' } : {}),
    ...(maxOutputTokens ? { maxOutputTokens } : {}),
  };
  const systemInstruction = system ? { parts: [{ text: system }] } : null;

  const start = keyIndex++;
  const combos = orderModels(models).map((model, i) => ({
    model,
    key: ALL_KEYS[(start + i) % ALL_KEYS.length],
  }));

  // don't duplicate a multi-megabyte photo upload — hedge text requests only
  const inlineBytes = parts.reduce((n, p) => n + (p.inline_data ? p.inline_data.data.length : 0), 0);
  const hedgeMs = inlineBytes > 2_000_000 ? 0 : HEDGE_MS;

  return new Promise((resolve, reject) => {
    const cancelers = new Set();
    let finished = false;
    let active = 0;
    let index = 0;
    let lastErr;
    let hedgeTimer = null;

    const stopAll = () => {
      for (const cancel of cancelers) cancel();
      cancelers.clear();
    };

    const finish = (err, text) => {
      if (finished) return;
      finished = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      stopAll();
      if (err) reject(err);
      else resolve(text);
    };

    const launch = () => {
      if (finished || index >= combos.length) return;
      const combo = combos[index++];
      const controller = new AbortController();
      const cancel = () => controller.abort();
      cancelers.add(cancel);
      active += 1;

      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      attemptModel(combo, parts, generation, systemInstruction, thinking, controller.signal)
        .then((text) => {
          clearTimeout(timer);
          active -= 1;
          cancelers.delete(cancel);
          finish(null, text);
        })
        .catch((err) => {
          clearTimeout(timer);
          active -= 1;
          cancelers.delete(cancel);
          if (finished) return;
          if (err.busy) modelDownUntil.set(combo.model, Date.now() + MODEL_DOWN_MS);
          lastErr = err.name === 'AbortError' || err.name === 'TimeoutError'
            ? new ApiError(502, 'Gemini took too long to answer — try again')
            : err;
          if (index < combos.length) launch();
          else if (active === 0) finish(lastErr);
        });
    };

    launch();
    if (hedgeMs > 0 && combos.length > 1) {
      // keep adding one more model every hedgeMs until one answers
      const hedge = () => {
        hedgeTimer = setTimeout(() => {
          if (finished || index >= combos.length) return;
          launch();
          hedge();
        }, hedgeMs);
      };
      hedge();
    }
  });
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
