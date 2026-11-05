// summarize.js — extractive auto-summarizer for published lessons.
//
// Deterministic "AI" summary: ranks sentences by keyword frequency and keeps
// the strongest ones in original order. Teachers can edit the result after
// publishing. Swappable for a real LLM later.

const STOPWORDS = new Set(
  ('a an the and or but if while of to in on at for with by from as is are was were be been being '
    + 'this that these those it its their our your they we you he she i very so such more most not no')
    .split(' ')
);

function sentences(text) {
  return String(text ?? '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function keywords(text) {
  const counts = new Map();
  for (const word of String(text ?? '').toLowerCase().match(/[a-z][a-z']+/g) || []) {
    if (word.length < 3 || STOPWORDS.has(word)) continue;
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  return counts;
}

function summarize(text, maxSentences = 3) {
  const sents = sentences(text);
  if (sents.length <= maxSentences) return sents.join(' ');

  const freq = keywords(text);
  const scored = sents.map((sentence, index) => {
    let score = 0;
    for (const word of (sentence.toLowerCase().match(/[a-z][a-z']+/g) || [])) {
      score += freq.get(word) || 0;
    }
    return { index, score: score / Math.sqrt(sentence.split(/\s+/).length) };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.index - b.index)
    .map((s) => sents[s.index])
    .join(' ');
}

module.exports = { summarize };
