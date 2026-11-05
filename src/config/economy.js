// economy.js — central point economy constants. Change here, applies everywhere.
module.exports = {
  // Student: base reward for an exam completed with full marks (teachers can boost per-exam)
  FULL_MARK_STUDENT_REWARD: 2,

  // Teacher: bonus when a student scores full marks on their quiz
  TEACHER_FULLMARK_BONUS: 2,

  // Teacher: bonus for adding a custom learning note / accessibility assessment
  LEARNING_NOTE_BONUS: 2,

  // Exams: minimum percent to pass (passing earns the reward; the grade is always recorded)
  EXAM_PASS_PERCENT: 80,
};
