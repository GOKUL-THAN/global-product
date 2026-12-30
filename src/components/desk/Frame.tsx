import { Loader2 } from 'lucide-react';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

export function Frame({ title, subtitle, notice, loading, children }: { title: string; subtitle: string; notice: NoticeState; loading: boolean; children: React.ReactNode }) {
  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">{title}</h1>
        <p className="mt-1 text-sm text-gray-500">{subtitle}</p>
      </div>
      <Notice notice={notice} />
      {loading ? <div className="card p-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-600" /></div> : children}
    </div>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="card p-8 text-center text-sm text-gray-500">{children}</p>;
