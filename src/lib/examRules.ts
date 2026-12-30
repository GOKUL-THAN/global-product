/** Exam settings and rules that both the browser and the server use. */
export const EXAM_CATEGORIES: [string, string][] = [
  ['TUITION', 'Tuition assessment'], ['SCHOOL', 'School examination'], ['LANGUAGE', 'Language test'], ['ENTRANCE', 'Entrance examination'],
  ['JEE', 'JEE'], ['NEET', 'NEET'], ['UPSC', 'UPSC'], ['TNPSC', 'TNPSC'], ['BANKING', 'Banking'], ['SSC', 'SSC'], ['RAILWAY', 'Railway'],
  ['COMPETITIVE', 'Other competitive exam'],
];
export const EXAM_LANGUAGES = ['English', 'Tamil', 'Hindi', 'Telugu', 'Malayalam', 'Kannada', 'French', 'Sanskrit', 'Bilingual', 'Other'];

export const MAX_EXAM_QUESTIONS = 300;
const FULL_LENGTH_MIN = 25;
const SHORT_ALLOWED = ['', 'TUITION', 'SCHOOL', 'LANGUAGE'];

export interface ExamConfig {
  testId: string;
  subject: string;
  language: string;
  instructions: string;
  /** Leaving the exam this many times reaches the limit. */
  maxViolations: number;
  onLimit: 'SUBMIT' | 'FLAG';
  /** When any of these lists has entries, only those students see the exam. */
  studentIds: string[];
  batchIds: string[];
  classIds: string[];
}

export const defaultConfig = (testId: string): ExamConfig => ({
  testId, subject: '', language: 'English', instructions: '', maxViolations: 3, onLimit: 'SUBMIT', studentIds: [], batchIds: [], classIds: [],
});

export const isAssigned = (c: ExamConfig) => c.studentIds.length + c.batchIds.length + c.classIds.length > 0;

export function assignedTo(c: ExamConfig, student: { userId: string; classId: string | null; batchIds: string[] }): boolean {
  return c.studentIds.includes(student.userId) || (!!student.classId && c.classIds.includes(student.classId)) || student.batchIds.some((id) => c.batchIds.includes(id));
}

/** Why an exam may not be published yet, or null. */
export function publishProblem(category: string | null, questions: number): string | null {
  if (!questions) return 'Add questions before publishing the test.';
  if (questions > MAX_EXAM_QUESTIONS) return `An exam can have at most ${MAX_EXAM_QUESTIONS} questions.`;
  if (!SHORT_ALLOWED.includes(category ?? '') && questions < FULL_LENGTH_MIN) return `Competitive and entrance exams need at least ${FULL_LENGTH_MIN} questions (this one has ${questions}).`;
  return null;
}
