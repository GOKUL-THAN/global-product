import ExamEditor from '@/components/exam/ExamEditor';

export const metadata = { title: 'Exam settings — teacher' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ExamEditor testId={(await params).id} base="/teacher/tests" />;
}
