import { saveUpload } from '@/lib/files';
import { MAX_UPLOAD } from '@/lib/fileTypes';

export const MAX_QUESTION_FILE = MAX_UPLOAD;
export const QUESTION_FILE_PREFIX = 'question-';
export const QUESTION_FILE_URL = /^\/api\/question-files\/[a-z0-9]+\?t=(image|pdf|audio|video|file)$/;

export async function saveQuestionFile(file: File): Promise<string> {
  const saved = await saveUpload(file, `${QUESTION_FILE_PREFIX}${Date.now()}`);
  return `/api/question-files/${saved.id}?t=${saved.kind}`;
}
