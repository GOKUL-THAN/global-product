import { defaultConfig, isAssigned, type ExamConfig } from './examRules';
import { getRecord, listRecords, putRecord, removeRecord } from './store';

export async function getExamConfig(testId: string): Promise<ExamConfig> {
  return { ...defaultConfig(testId), ...((await getRecord<ExamConfig>('exam', testId)) ?? {}) };
}

export const saveExamConfig = (config: ExamConfig) => putRecord('exam', config.testId, config);
export const deleteExamConfig = (testId: string) => removeRecord('exam', testId);

/** Exams limited to chosen students, batches or classes. */
export async function assignedConfigs(): Promise<ExamConfig[]> {
  return (await listRecords<ExamConfig>('exam')).map((c) => ({ ...defaultConfig(c.testId), ...c })).filter(isAssigned);
}
