'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inputCls, Modal } from '@/components/ui';

interface Job {
  id: string;
  code: string;
  title: string;
  location?: string | null;
  employmentType: string;
  openings: number;
  description?: string | null;
}

export default function PublicCareersPage() {
  const { slug } = useParams<{ slug: string }>();
  const [orgName, setOrgName] = useState('');
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [err, setErr] = useState('');
  const [applying, setApplying] = useState<Job | null>(null);
  const [form, setForm] = useState({ fullName: '', email: '', phone: '' });
  const [submitErr, setSubmitErr] = useState('');
  const [doneMsg, setDoneMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ organization: { name: string }; jobs: Job[] }>(`/public/careers/${encodeURIComponent(slug)}`, { auth: false })
      .then((res) => {
        setOrgName(res.organization.name);
        setJobs(res.jobs);
      })
      .catch((e) => setErr(errMsg(e)));
  }, [slug]);

  async function submitApplication(e: React.FormEvent) {
    e.preventDefault();
    if (!applying) return;
    setSubmitErr('');
    setBusy(true);
    try {
      const res = await post<{ message: string }>(`/public/careers/${encodeURIComponent(slug)}/apply`, {
        jobId: applying.id,
        fullName: form.fullName,
        email: form.email,
        phone: form.phone || undefined,
      }, false);
      setDoneMsg(res.message);
      setApplying(null);
      setForm({ fullName: '', email: '', phone: '' });
    } catch (x) {
      setSubmitErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  }

  if (err) return <main className="mx-auto max-w-3xl p-8"><p role="alert" className="text-danger">{err}</p></main>;
  if (!jobs) return <main className="mx-auto max-w-3xl p-8 text-faint">Loading Careers…</main>;

  return (
    <main className="mx-auto max-w-4xl p-6 space-y-6">
      <header className="border-b border-line pb-4">
        <p className="text-xs uppercase tracking-wider text-accent-text font-semibold">Careers</p>
        <h1 className="text-2xl font-bold">Join {orgName}</h1>
      </header>

      {doneMsg && <p role="status" className="rounded-md bg-success-soft px-4 py-3 text-sm text-success">{doneMsg}</p>}

      {jobs.length === 0 ? (
        <p className="text-sm text-faint">No open positions right now. Check back soon.</p>
      ) : (
        <div className="space-y-3">
          {jobs.map((j) => (
            <div key={j.id} className="rounded-xl bg-surface p-5 ring-1 ring-line flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-faint">{j.code}</span>
                  <h2 className="text-lg font-semibold">{j.title}</h2>
                </div>
                <p className="text-xs text-faint">
                  {[j.location || 'Remote / Flexible', j.employmentType, `${j.openings} opening(s)`].join(' · ')}
                </p>
                {j.description && <p className="text-sm text-fg pt-1 whitespace-pre-wrap">{j.description}</p>}
              </div>
              <button className={btn} onClick={() => { setSubmitErr(''); setApplying(j); }}>Apply</button>
            </div>
          ))}
        </div>
      )}

      {applying && (
        <Modal title={`Apply for ${applying.title}`} onClose={() => setApplying(null)}>
          <form onSubmit={submitApplication} className="space-y-3">
            <label className="block text-sm">Full name *
              <input required className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </label>
            <label className="block text-sm">Email *
              <input required type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <label className="block text-sm">Phone
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </label>
            {submitErr && <p role="alert" className="text-sm text-danger">{submitErr}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={btn2} onClick={() => setApplying(null)}>Cancel</button>
              <button disabled={busy} className={btn}>{busy ? 'Submitting…' : 'Submit application'}</button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  );
}
