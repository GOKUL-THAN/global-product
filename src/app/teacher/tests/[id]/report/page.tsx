import ExamReport from '@/components/exam/ExamReport';

export const metadata = { title: 'Exam results — teacher' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ExamReport testId={(await params).id} base="/teacher/tests" />;
}
