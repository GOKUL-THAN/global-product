import ExamMonitor from '@/components/exam/ExamMonitor';

export const metadata = { title: 'Live exam monitor — teacher' };

export default function Page() {
  return <ExamMonitor base="/teacher/tests" />;
}
