'use client';

import { useEffect, useState } from 'react';
import { HelpCircle, Sparkles, Send, Loader2, AlertCircle } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface DoubtItem {
  id: string;
  title: string;
  description: string;
  subjectName: string | null;
  status: string;
  createdAt: string;
  replies: { id: string; content: string; user: { firstName: string; lastName: string; role: string } }[];
}

export default function StudentDoubtsPage() {
  const [doubts, setDoubts] = useState<DoubtItem[]>([]);
  const [form, setForm] = useState({ title: '', subjectName: 'Physics', description: '' });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [aiError, setAiError] = useState<NoticeState>(null);

  const [aiMode, setAiMode] = useState<'DOUBT' | 'STUDY_PLAN' | 'FLASHCARDS'>('DOUBT');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiSubject, setAiSubject] = useState('Physics');
  const [aiResponse, setAiResponse] = useState<{ answer: string; disclaimer: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const loadDoubts = async () => {
    const res = await apiRequest<{ doubts: DoubtItem[] }>('/api/student/doubts');
    if (res.ok) setDoubts(res.data.doubts || []);
    else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    loadDoubts();
  }, []);

  const submitDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const res = await apiRequest('/api/student/doubts', 'POST', form);
    setSaving(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Your doubt has been sent to the faculty.' });
    setForm({ title: '', subjectName: 'Physics', description: '' });
    loadDoubts();
  };

  const askAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiLoading(true);
    setAiError(null);
    const res = await apiRequest('/api/ai/assistant', 'POST', { mode: aiMode, prompt: aiPrompt, subject: aiSubject });
    if (res.ok) setAiResponse(res.data);
    else setAiError({ type: 'error', message: res.error });
    setAiLoading(false);
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Doubt Support &amp; AI Study Assistant</h1>
        <p className="text-sm text-gray-500 mt-1">Submit questions to subject faculty or get structured concept hints instantly.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card p-6 space-y-4">
          <h2 className="font-display font-bold text-gray-900 flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-brand-600" /> Ask a Faculty Member
          </h2>
          <Notice notice={notice} />
          <form onSubmit={submitDoubt} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input aria-label="Topic / Question title"
                required
                minLength={3}
                maxLength={200}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Topic / Question title"
                className="input-field py-2 text-sm"
              />
              <select
                aria-label="Subject"
                value={form.subjectName}
                onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
                className="input-field py-2 text-sm"
              >
                <option>Physics</option>
                <option>Chemistry</option>
                <option>Mathematics</option>
                <option>Biology</option>
                <option>English</option>
                <option>Tamil</option>
              </select>
            </div>
            <textarea aria-label="Describe your doubt and where you got stuck"
              required
              minLength={10}
              maxLength={5000}
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe your doubt and where you got stuck..."
              className="input-field text-sm"
            />
            <button type="submit" disabled={saving} className="btn-primary text-xs px-5 py-2.5">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Send className="w-3.5 h-3.5" /> Submit Doubt</>}
            </button>
          </form>

          <div className="pt-4 border-t border-gray-100 space-y-3">
            <h3 className="font-semibold text-xs text-gray-500 uppercase">Your Doubts ({doubts.length})</h3>
            {doubts.map((d) => (
              <div key={d.id} className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold text-gray-900">{d.title}</span>
                  <span className="badge-primary text-[10px]">{d.status}</span>
                </div>
                <p className="text-xs text-gray-600">{d.description}</p>
                {d.replies.map((r) => (
                  <div key={r.id} className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
                    <span className="font-bold text-brand-700">{r.user.firstName} ({r.user.role}): </span>
                    <span className="text-gray-700">{r.content}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="card p-6 space-y-4 h-fit">
          <h2 className="font-display font-bold text-gray-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" /> AI Study Assistant (Guided)
          </h2>
          <form onSubmit={askAi} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <select aria-label="Type of help" value={aiMode} onChange={(e) => setAiMode(e.target.value as typeof aiMode)} className="input-field py-2 text-sm">
                <option value="DOUBT">Concept Explanation</option>
                <option value="STUDY_PLAN">Study Plan Guidance</option>
                <option value="FLASHCARDS">Flashcard Generator</option>
              </select>
              <select aria-label="Subject" value={aiSubject} onChange={(e) => setAiSubject(e.target.value)} className="input-field py-2 text-sm">
                <option>Physics</option>
                <option>Chemistry</option>
                <option>Mathematics</option>
                <option>Biology</option>
                <option>English</option>
              </select>
            </div>
            <textarea aria-label="Ask a conceptual question or request flashcards for a chapter"
              required
              minLength={3}
              maxLength={1500}
              rows={3}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Ask a conceptual question or request flashcards for a chapter..."
              className="input-field text-sm"
            />
            <button type="submit" disabled={aiLoading} className="btn-secondary text-xs px-5 py-2.5">
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Get Study Guidance'}
            </button>
          </form>

          <Notice notice={aiError} />

          {aiResponse && (
            <div className="space-y-2 pt-2">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                {aiResponse.answer}
              </div>
              <p className="text-[11px] text-amber-700 flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                {aiResponse.disclaimer}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
