// strict answer-key grading engine.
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

// True/false accepts the common spellings as well as the exact key words.
function truthySpelling(text) {
  const n = normalize(text);
  if (['true', 't', 'yes', 'y'].includes(n)) return 'true';
  if (['false', 'f', 'no', 'n'].includes(n)) return 'false';
  return n;
}

// The attempt payload may be an array (index-aligned) or a map of
// question numbers ("1".."n") — both arrive from the UI. Normalize to an array.
function toAnswerList(answers, count) {
  if (Array.isArray(answers)) return answers;
  if (answers && typeof answers === 'object') {
    // map keys are 1-based question numbers; holes stay blank
    const list = [];
    for (const [k, v] of Object.entries(answers)) {
      if (/^\d+$/.test(k)) list[Number(k) - 1] = v;
    }
    return list;
  }
  return [];
}

// Grade a full attempt.
// questions: [{ prompt, answer, type, options, points }]
// answers:   index-aligned array of student responses; "" if blank
function gradeAttempt(questions, answers) {
  const list = toAnswerList(answers, questions.length);
  const results = [];
  let score = 0;
  let maxScore = 0;

  questions.forEach((q, i) => {
    const value = Number(q.points) || 0;
    maxScore += value;
    const response = list[i] ?? '';
    const correct =
      q.type === 'true_false' ? matches(q.answer, truthySpelling(response)) : matches(q.answer, response);
    if (correct) score += value;
    results.push({
      prompt: q.prompt,
      given: response, // what the student actually wrote (for the review screen)
      correct,
      earned: correct ? value : 0,
      value,
      key: correct ? null : q.answer, // reveal the accepted answer only when missed
    });
  });

  return { score, maxScore, results, fullMarks: score === maxScore };
}

module.exports = { gradeAttempt, normalize };
