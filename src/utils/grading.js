// grading.js — strict answer-key grading engine ("AI" grader).
//
// Design goal: eliminate miscorrections. A response is accepted ONLY when it
// matches the teacher's answer key after normalization. No fuzzy matching,
// no partial credit for wrong answers. This is deterministic, so grading is
// 100% accurate relative to the key the teacher provided. A real LLM grader
// could replace this file later without touching any service code.

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .trim()
    .replace(/[.,;:!?"'`()[\]{}]/g, '')
    .replace(/\s+/g, ' ');
}

// One answer key may allow alternatives separated by | (e.g. "paris|city of light")
function matches(key, response) {
  const accepted = String(key)
    .split('|')
    .map((k) => normalize(k))
    .filter(Boolean);
  const responseNorm = normalize(response);
  if (!responseNorm) return false;
  return accepted.some((k) => k === responseNorm);
}

// Grade a full attempt.
// questions: [{ prompt, answer, points }]
// answers:   array/array-like of student responses, index-aligned; "" if blank
function gradeAttempt(questions, answers) {
  const results = [];
  let score = 0;
  let maxScore = 0;

  questions.forEach((q, i) => {
    const value = Number(q.points) || 0;
    maxScore += value;
    const correct = matches(q.answer, answers?.[i] ?? '');
    if (correct) score += value;
    results.push({
      prompt: q.prompt,
      correct,
      earned: correct ? value : 0,
      value,
      key: correct ? null : q.answer, // reveal the accepted answer only when missed
    });
  });

  return { score, maxScore, results, fullMarks: score === maxScore };
}

module.exports = { gradeAttempt, normalize };
