import { randomUUID } from 'crypto';
import type { Prisma } from '@prisma/client';
import type { ImportedQuestion } from '@/lib/questionImport';

/**
 * Saves many questions in three statements. One at a time, a full exam paper takes longer than the
 * server allows, because every statement is a round trip to the database.
 */
export async function saveQuestions(
  tx: Prisma.TransactionClient,
  questions: (ImportedQuestion & { negativeMarks: number; diagramUrl?: string })[],
  authorId: string,
  testId?: string,
  lastNumber = 0
): Promise<void> {
  const rows = questions.map((question) => ({ id: randomUUID(), question }));
  await tx.question.createMany({
    data: rows.map(({ id, question: q }) => ({
      id,
      text: q.text,
      type: q.type,
      marks: q.marks ?? 4,
      negativeMarks: q.negativeMarks,
      explanation: q.explanation,
      diagramUrl: q.diagramUrl,
      authorId,
    })),
  });
  await tx.questionOption.createMany({
    data: rows.flatMap(({ id, question }) => question.options.map((o, sortOrder) => ({ ...o, sortOrder, questionId: id }))),
  });
  if (testId) {
    await tx.testQuestion.createMany({ data: rows.map(({ id }, i) => ({ testId, questionId: id, number: lastNumber + i + 1 })) });
  }
}
