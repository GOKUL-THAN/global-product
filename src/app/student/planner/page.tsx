'use client';

import { useEffect, useState } from 'react';
import { Calendar, Plus, Trash2, CheckCircle2, Circle } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface TaskItem {
  id: string;
  subject: string;
  topic: string;
  day: string;
  durationMins: number;
  done: boolean;
}

interface PlanRecord {
  id: string;
  title: string;
  data: {
    examGoal?: string;
    tasks: TaskItem[];
  };
}

const SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'English'];
const emptyDraft = { day: 'Monday', topic: '', durationMins: 60, subject: 'Physics' };

export default function StudentPlannerPage() {
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Physics');
  const [topic, setTopic] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { day: string; topic: string; durationMins: number; subject: string }>>({});
  const [notice, setNotice] = useState<NoticeState>(null);

  const draftFor = (planId: string) => drafts[planId] ?? emptyDraft;
  const setDraft = (planId: string, patch: Partial<typeof emptyDraft>) =>
    setDrafts((prev) => ({ ...prev, [planId]: { ...(prev[planId] ?? emptyDraft), ...patch } }));

  const load = async () => {
    const res = await apiRequest<{ plans: PlanRecord[] }>('/api/student/study-plans');
    if (res.ok) setPlans(res.data.plans || []);
    else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
  }, []);

  const createPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setNotice(null);
    const res = await apiRequest('/api/student/study-plans', 'POST', {
      title,
      data: {
        examGoal: 'JEE / NEET / Boards',
        tasks: topic.trim()
          ? [{ id: crypto.randomUUID(), subject, topic: topic.trim(), day: 'Monday', durationMins: 60, done: false }]
          : [],
      },
    });
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setTitle('');
    setTopic('');
    load();
  };

  const saveTasks = async (plan: PlanRecord, tasks: TaskItem[]) => {
    setNotice(null);
    const res = await apiRequest('/api/student/study-plans', 'PATCH', { id: plan.id, data: { ...plan.data, tasks } });
    if (!res.ok) setNotice({ type: 'error', message: res.error });
    else load();
    return res.ok;
  };

  const addTask = async (plan: PlanRecord) => {
    const draft = draftFor(plan.id);
    if (!draft.topic.trim()) {
      setNotice({ type: 'error', message: 'Type a topic before adding a task.' });
      return;
    }
    if (!Number.isInteger(draft.durationMins) || draft.durationMins < 10 || draft.durationMins > 360) {
      setNotice({ type: 'error', message: 'Duration must be between 10 and 360 minutes.' });
      return;
    }
    const saved = await saveTasks(plan, [
      ...(plan.data.tasks || []),
      { id: crypto.randomUUID(), subject: draft.subject, topic: draft.topic.trim(), day: draft.day, durationMins: draft.durationMins, done: false },
    ]);
    if (saved) setDraft(plan.id, { topic: '' });
  };

  const toggleTask = async (plan: PlanRecord, taskId: string) => {
    const nextTasks = (plan.data.tasks || []).map((t) =>
      t.id === taskId ? { ...t, done: !t.done } : t
    );
    await saveTasks(plan, nextTasks);
  };

  const deletePlan = async (id: string) => {
    if (!window.confirm('Delete this study plan and all its tasks?')) return;
    const res = await apiRequest(`/api/student/study-plans?id=${id}`, 'DELETE');
    if (!res.ok) setNotice({ type: 'error', message: res.error });
    else load();
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Study Planner</h1>
        <p className="text-sm text-gray-500 mt-1">Create weekly study schedules, set chapter goals, and mark completed sessions.</p>
      </div>

      <Notice notice={notice} />

      <form onSubmit={createPlan} className="card p-5 grid sm:grid-cols-5 gap-3 items-end">
        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-gray-600 mb-1">Plan Title *</label>
          <input aria-label="Plan title" required minLength={2} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Week 1 Physics & Maths" className="input-field py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Subject</label>
          <select aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="input-field py-2 text-sm">
            {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">First Topic</label>
          <input aria-label="First topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Kinematics" className="input-field py-2 text-sm" />
        </div>
        <button type="submit" className="btn-primary py-2.5 text-xs">
          <Plus className="w-4 h-4" /> Create Plan
        </button>
      </form>

      {plans.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">
          <Calendar className="w-10 h-10 text-brand-600 mx-auto mb-3" />
          No study plans created yet. Use the form above to start your weekly plan.
        </div>
      ) : (
        <div className="space-y-4">
          {plans.map((plan) => (
            <div key={plan.id} className="card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-gray-900 text-lg">{plan.title}</h2>
                <button type="button" onClick={() => deletePlan(plan.id)} className="text-xs text-red-600 hover:underline inline-flex items-center gap-1">
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>

              <div className="space-y-2">
                {(plan.data.tasks || []).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTask(plan, t.id)}
                    className="w-full text-left p-3 rounded-xl border border-gray-100 hover:bg-gray-50 flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="flex items-center gap-2.5">
                      {t.done ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Circle className="w-4 h-4 text-gray-300" />}
                      <span className={t.done ? 'line-through text-gray-400' : 'text-gray-800 font-medium'}>
                        {t.subject}: {t.topic}
                      </span>
                    </span>
                    <span className="text-xs text-gray-400">{t.day} · {t.durationMins}m</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
                <select aria-label="Day" value={draftFor(plan.id).day} onChange={(e) => setDraft(plan.id, { day: e.target.value })} className="input-field max-w-[130px] py-1.5 text-xs">
                  {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
                <select aria-label="Task subject" value={draftFor(plan.id).subject} onChange={(e) => setDraft(plan.id, { subject: e.target.value })} className="input-field max-w-[140px] py-1.5 text-xs">
                  {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
                </select>
                <input aria-label="Add topic"
                  value={draftFor(plan.id).topic}
                  onChange={(e) => setDraft(plan.id, { topic: e.target.value })}
                  placeholder="Add topic..."
                  className="input-field max-w-xs py-1.5 text-xs"
                />
                <input
                  type="number"
                  aria-label="Minutes"
                  min={10}
                  max={360}
                  value={draftFor(plan.id).durationMins}
                  onChange={(e) => setDraft(plan.id, { durationMins: Number(e.target.value) })}
                  className="input-field max-w-[90px] py-1.5 text-xs"
                />
                <button type="button" onClick={() => addTask(plan)} className="btn-secondary py-1.5 px-3 text-xs">
                  + Add Task
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
