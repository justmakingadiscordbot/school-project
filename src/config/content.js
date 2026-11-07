// content rules for quizzes, homework and exams.
// Question types: 'short' (short answer), 'true_false', 'multiple_choice',
// 'complete' (complete the sentence / fill the blank).
const QUESTION_TYPES = ['short', 'true_false', 'multiple_choice', 'complete'];

// Fixed paper sizes: every exam has exactly 5 questions, every homework 15.
const EXAM_QUESTION_COUNT = 5;
const HOMEWORK_QUESTION_COUNT = 15;

const QUESTION_TYPE_LABELS = {
  short: 'Short answer',
  true_false: 'True or false',
  multiple_choice: 'Multiple choice',
  complete: 'Complete the sentence',
};

// Typed (short) answers are meaning-graded by AI when the exact key misses —
// "same idea, different words" earns the point. Set AI_GRADE_SHORT=false to force strict keys.
const AI_GRADE_SHORT = process.env.AI_GRADE_SHORT !== 'false';

module.exports = { QUESTION_TYPES, EXAM_QUESTION_COUNT, HOMEWORK_QUESTION_COUNT, QUESTION_TYPE_LABELS, AI_GRADE_SHORT };
