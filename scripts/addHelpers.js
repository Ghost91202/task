const fs = require('fs');
let p = 'database/localDb.ts';
let code = fs.readFileSync(p, 'utf8');

if (!code.includes('ExamQuestion')) {
  code = code.replace(
    '  ExamTopic,',
    '  ExamTopic,\n  ExamQuestion,\n  ExamAttempt,\n  QuestionType,'
  );
}

const helpers = `
export async function getLocalExamQuestions( examId: string ): Promise<ExamQuestion[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    exam_id: string;
    question_text: string;
    question_type: QuestionType;
    options: string | null;
    correct_answers: string;
    explanation: string | null;
    sort_order: number;
  }>(
    'SELECT * FROM local_exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC',
    [ examId ]
  );
  return rows.map( ( row ) => ({
    ...row,
    options: row.options ? JSON.parse( row.options ) : [],
    correct_answers: row.correct_answers ? JSON.parse( row.correct_answers ) : [],
  }) );
}

export async function saveLocalExamQuestion( question: ExamQuestion ): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO local_exam_questions (id, exam_id, question_text, question_type, options, correct_answers, explanation, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      question.id,
      question.exam_id,
      question.question_text,
      question.question_type,
      question.options ? JSON.stringify( question.options ) : null,
      JSON.stringify( question.correct_answers ),
      question.explanation || null,
      question.sort_order || 0,
    ]
  );
}

export async function deleteLocalExamQuestion( questionId: string ): Promise<void> {
  const db = await getDb();
  await db.runAsync( 'DELETE FROM local_exam_questions WHERE id = ?', [ questionId ] );
}

export async function saveLocalExamAttempt( attempt: ExamAttempt ): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO local_exam_attempts (id, exam_id, user_id, score_percentage, total_questions, correct_answers_count, passed, time_spent_seconds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      attempt.id,
      attempt.exam_id,
      attempt.user_id,
      attempt.score_percentage,
      attempt.total_questions,
      attempt.correct_answers_count,
      attempt.passed ? 1 : 0,
      attempt.time_spent_seconds,
      attempt.created_at,
    ]
  );
}

export async function getLocalExamAttempts( userId: string, examId?: string ): Promise<ExamAttempt[]> {
  const db = await getDb();
  const query = examId
    ? 'SELECT * FROM local_exam_attempts WHERE user_id = ? AND exam_id = ? ORDER BY created_at DESC'
    : 'SELECT * FROM local_exam_attempts WHERE user_id = ? ORDER BY created_at DESC';
  const params = examId ? [ userId, examId ] : [ userId ];
  const rows = await db.getAllAsync<{
    id: string;
    exam_id: string;
    user_id: string;
    score_percentage: number;
    total_questions: number;
    correct_answers_count: number;
    passed: number;
    time_spent_seconds: number;
    created_at: string;
  }>( query, params );
  return rows.map( ( row ) => ({
    ...row,
    passed: Boolean( row.passed ),
  }) );
}
`;

if (!code.includes('getLocalExamQuestions')) {
  code = code + helpers;
  fs.writeFileSync(p, code, 'utf8');
  console.log('Appended exam helpers to localDb.ts');
}
