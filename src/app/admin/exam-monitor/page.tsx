import ExamMonitor from '@/components/exam/ExamMonitor';

export const metadata = { title: 'Live exam monitor — admin' };

export default function Page() {
  return <ExamMonitor base="/tests" />;
}
