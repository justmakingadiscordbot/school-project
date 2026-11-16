// Deterministic math equivalence for typed answers.
//
// School answers come in endless equivalent shapes: "5", "5 cm", "x = 5",
// "√25", "25^(1/2)", "10/2", "0.5" vs "1/2", Arabic-Indic digits "٥".
// This module normalizes all of them and, when both sides evaluate to a
// number, compares the values. It never guesses — anything it cannot parse
// falls through to the AI meaning pass.

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const UNIT_WORDS = new Set([
  'cm', 'mm', 'km', 'm', 'meter', 'meters', 'metre', 'metres',
  'kg', 'g', 'mg', 'gram', 'grams', 'kilogram', 'kilograms',
  's', 'sec', 'secs', 'second', 'seconds', 'min', 'mins', 'minute', 'minutes',
  'h', 'hr', 'hrs', 'hour', 'hours', 'ms',
  'n', 'newton', 'newtons', 'j', 'joule', 'joules', 'pa', 'pascal', 'w', 'watt', 'watts',
  'l', 'liter', 'liters', 'litre', 'litres', 'ml',
  'unit', 'units', 'degree', 'degrees', 'deg', 'degs', 'celsius', 'kph', 'kmh', 'mph',
  'sq', 'square', 'cubic', 'area', 'total', 'answer', 'equals', 'is', 'the', 'value',
  'a', 'b', 'c', 'x', 'y', 'z', 'side', 'length', 'angle', 'theta',
]);

function toWesternDigits(text) {
  return String(text ?? '').replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

// "5 cm", "x = 5", "answer is 5" → "5"
function stripWords(text) {
  let t = toWesternDigits(text).toLowerCase();
  // drop a leading "x =" / "y =" / "answer =" style prefix
  t = t.replace(/^[a-zθ]\s*=\s*/, '').replace(/^(answer|result|value|area|perimeter|the answer|final answer)\s*(is|=|:)?\s*/, '');
  // units attached to the number: "5cm", "5 m", "45°"
  t = t.replace(
    /(\d)\s*(cm|mm|km|kg|mg|ml|ms|kmh|kph|mph|newtons?|joules?|degrees?|degs?|metres?|meters?|grams?|kilograms?|seconds?|minutes?|hours?|hrs?|secs?|watts?|pascals?|litres?|liters?|units?|m|s|h|g|n|l)\b/g,
    '$1'
  );
  t = t.replace(/°/g, '');
  // filler/unit words standing alone
  t = t
    .split(/\s+/)
    .filter((w) => w && !UNIT_WORDS.has(w.replace(/[.,;:!?°"']/g, '')))
    .join(' ')
    .trim();
  return t;
}

// Normalize a math string into a canonical evaluatable expression.
// Returns null when the string is not (purely) math.
function toMathExpression(text) {
  let t = stripWords(text);
  if (!t) return null;
  // symbol swaps
  t = t
    .replace(/[×·∙]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/√/g, 'sqrt')
    .replace(/π/g, 'pi')
    .replace(/\*\*/g, '^')
    .replace(/,/g, ''); // thousands separators
  // percent is kept as the plain number (80% ≡ 80) — the AI pass handles 0.8-style forms
  t = t.replace(/(\d+(?:\.\d+)?)\s*%/g, '$1');
  // superscript-ish forms: 5² / x² → ^2
  t = t.replace(/²/g, '^2').replace(/³/g, '^3');
  // drop trailing punctuation
  t = t.replace(/[.,;:!?]+$/, '').trim();
  if (!t) return null;
  // every word-ish token must be a known math function — anything else is prose
  const words = t.match(/[a-z]+/gi) || [];
  const allowed = new Set(['sqrt', 'pi', 'sin', 'cos', 'tan', 'e']);
  if (words.some((w) => !allowed.has(w.toLowerCase()))) return null;
  if (!/\d|pi|sqrt/i.test(t)) return null; // must contain a number-ish atom
  return t;
}

// Evaluate a normalized expression to a number (null when impossible).
function evaluate(expr) {
  if (!expr) return null;
  let js = expr
    .replace(/\^/g, '**')
    .replace(/sqrt\s*\(/g, 'Math.sqrt(')
    .replace(/sqrt\s+(\d+(?:\.\d+)?)/g, 'Math.sqrt($1)')
    .replace(/sqrt(\d+(?:\.\d+)?)/g, 'Math.sqrt($1)')
    .replace(/\bsin\s*\(/g, 'Math.sin(')
    .replace(/\bcos\s*\(/g, 'Math.cos(')
    .replace(/\btan\s*\(/g, 'Math.tan(')
    .replace(/\bpi\b/g, 'Math.PI');
  if (!/^[\d\s+\-*/().,MathsqrtcoitanPI]+$/.test(js.replace(/Math\.(sqrt|sin|cos|tan|PI)/g, ''))) {
    return null;
  }
  try {
    // eslint-disable-next-line no-new-func
    const value = Function(`"use strict"; return (${js});`)();
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

// True when two typed answers are the same mathematical value.
function mathEquivalent(a, b) {
  const ea = evaluate(toMathExpression(a));
  if (ea === null) return false;
  const eb = evaluate(toMathExpression(b));
  if (eb === null) return false;
  const scale = Math.max(Math.abs(ea), Math.abs(eb), 1);
  return Math.abs(ea - eb) <= 1e-9 * scale;
}

// True when BOTH sides look like math at all (used to decide AI vs deterministic).
function looksLikeMath(text) {
  return toMathExpression(text) !== null;
}

module.exports = { mathEquivalent, looksLikeMath, toMathExpression, evaluate };
