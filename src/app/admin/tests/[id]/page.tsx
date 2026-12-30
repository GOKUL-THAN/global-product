import ExamEditor from '@/components/exam/ExamEditor';

export const metadata = { title: 'Exam settings — admin' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ExamEditor testId={(await params).id} base="/tests" />;
}
