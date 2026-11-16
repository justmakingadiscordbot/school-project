// content rules for quizzes, homework and exams.
// Question types: 'short' (short answer), 'true_false', 'multiple_choice',
// 'complete' (complete the sentence / fill the blank), 'diagram' (drawn from
// diagram JSON — any shape: triangles, circles, axes, force arrows…), and
// 'equation' (a math/physics calculation whose answer is a value or expression).
const QUESTION_TYPES = ['short', 'true_false', 'multiple_choice', 'complete', 'diagram', 'equation'];

// Fixed paper sizes: every exam has exactly 10 questions, every homework 15.
const EXAM_QUESTION_COUNT = 10;
const HOMEWORK_QUESTION_COUNT = 15;

const QUESTION_TYPE_LABELS = {
  diagram: 'Geometry / diagram',
  equation: 'Math equation',
  short: 'Short answer',
  true_false: 'True or false',
  multiple_choice: 'Multiple choice',
  complete: 'Complete the sentence',
};

// Typed (short/equation/diagram) answers are meaning-graded by AI when the exact
// key misses — "same idea, different words" and equivalent math forms earn the point.
// Set AI_GRADE_SHORT=false to force strict keys only.
const AI_GRADE_SHORT = process.env.AI_GRADE_SHORT !== 'false';

module.exports = { QUESTION_TYPES, EXAM_QUESTION_COUNT, HOMEWORK_QUESTION_COUNT, QUESTION_TYPE_LABELS, AI_GRADE_SHORT };
