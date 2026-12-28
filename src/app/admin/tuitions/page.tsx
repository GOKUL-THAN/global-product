'use client';

import { useEffect, useState } from 'react';
import { Plus, Calendar, AlertCircle } from 'lucide-react';

interface ProgrammeItem {
  id: string;
  name: string;
  programmeType: string;
  academicLevel: string;
  batchFormat: string;
  feeAmount: number;
  feePeriod: string;
}

interface BranchItem {
  id: string;
  name: string;
  address: string;
  city: string;
  classrooms: { id: string; name: string; capacity: number }[];
}

interface BatchItem {
  id: string;
  name: string;
  code: string;
  mode: string;
  scheduleText: string | null;
  capacity: number;
  students: { id: string; student: { user: { firstName: string; lastName: string } } }[];
  timetable: { id: string; dayOfWeek: number; startTime: string; endTime: string; subjectName: string }[];
}

export default function AdminTuitionsPage() {
  const [programmes, setProgrammes] = useState<ProgrammeItem[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [students, setStudents] = useState<{ id: string; user: { firstName: string; lastName: string } }[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; user: { firstName: string; lastName: string } }[]>([]);
  const [error, setError] = useState('');

  const [progForm, setProgForm] = useState({ name: '', programmeType: 'SCHOOL_TUITION', academicLevel: 'Classes 6-12', batchFormat: 'HYBRID', feeInr: 4000 });
  const [batchForm, setBatchForm] = useState({ name: '', mode: 'HYBRID', scheduleText: 'Mon–Fri 5:00 PM', capacity: 15, branchId: '', teacherId: '' });
  const [slotForm, setSlotForm] = useState({ batchId: '', dayOfWeek: 1, startTime: '17:00', endTime: '18:30', subjectName: 'Mathematics', teacherId: '' });
  const [alloc, setAlloc] = useState({ batchId: '', studentId: '' });

  const load = async () => {
    const res = await fetch('/api/admin/tuitions');
    if (res.ok) {
      const data = await res.json();
      setProgrammes(data.programmes || []);
      setBranches(data.branches || []);
      setBatches(data.batches || []);
      setStudents(data.students || []);
      setTeachers(data.teachers || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const postAction = async (payload: Record<string, unknown>) => {
    setError('');
    const res = await fetch('/api/admin/tuitions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Action failed');
      return false;
    }
    load();
    return true;
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Tuitions, Branches, Batches &amp; Timetables</h1>
        <p className="text-sm text-gray-500 mt-1">Configure tuition programmes, classroom capacity, conflict-free timetables, and batch allocation.</p>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await postAction({ action: 'CREATE_PROGRAMME', ...progForm, feeAmount: progForm.feeInr * 100 })) {
              setProgForm({ ...progForm, name: '' });
            }
          }}
          className="card p-5 space-y-3"
        >
          <h2 className="font-display font-bold text-sm text-gray-900">Create Tuition Programme</h2>
          <input required value={progForm.name} onChange={(e) => setProgForm({ ...progForm, name: e.target.value })} placeholder="Programme name (e.g. CBSE Class 10 Maths & Science)" className="input-field py-2 text-sm" />
          <div className="grid grid-cols-3 gap-2">
            <select value={progForm.programmeType} onChange={(e) => setProgForm({ ...progForm, programmeType: e.target.value })} className="input-field py-2 text-xs">
              {['SCHOOL_TUITION', 'SUBJECT_TUITION', 'INDIVIDUAL', 'GROUP', 'ONLINE', 'OFFLINE', 'HYBRID', 'FOUNDATION', 'ADVANCED', 'COMPETITIVE', 'WEEKEND', 'HOLIDAY', 'REVISION', 'CRASH', 'REPEAT'].map((t) => (
                <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <input value={progForm.academicLevel} onChange={(e) => setProgForm({ ...progForm, academicLevel: e.target.value })} placeholder="Level" className="input-field py-2 text-xs" />
            <input type="number" min={0} max={10000000} value={progForm.feeInr} onChange={(e) => setProgForm({ ...progForm, feeInr: Number(e.target.value) })} placeholder="Fee ₹/mo" className="input-field py-2 text-xs" />
          </div>
          <button type="submit" className="btn-primary text-xs px-4 py-2"><Plus className="w-3.5 h-3.5" /> Add Programme</button>
        </form>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await postAction({ action: 'CREATE_BATCH', ...batchForm })) {
              setBatchForm({ ...batchForm, name: '' });
            }
          }}
          className="card p-5 space-y-3"
        >
          <h2 className="font-display font-bold text-sm text-gray-900">Create Batch</h2>
          <input required value={batchForm.name} onChange={(e) => setBatchForm({ ...batchForm, name: e.target.value })} placeholder="Batch name (e.g. JEE Morning Alpha)" className="input-field py-2 text-sm" />
          <div className="grid grid-cols-3 gap-2">
            <select value={batchForm.mode} onChange={(e) => setBatchForm({ ...batchForm, mode: e.target.value })} className="input-field py-2 text-xs">
              <option value="HYBRID">HYBRID</option>
              <option value="OFFLINE">OFFLINE</option>
              <option value="ONLINE">ONLINE</option>
            </select>
            <select value={batchForm.branchId} onChange={(e) => setBatchForm({ ...batchForm, branchId: e.target.value })} className="input-field py-2 text-xs">
              <option value="">Branch (optional)</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select value={batchForm.teacherId} onChange={(e) => setBatchForm({ ...batchForm, teacherId: e.target.value })} className="input-field py-2 text-xs">
              <option value="">Faculty (optional)</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.user.firstName} {t.user.lastName}</option>)}
            </select>
          </div>
          <input value={batchForm.scheduleText} onChange={(e) => setBatchForm({ ...batchForm, scheduleText: e.target.value })} placeholder="Schedule summary" className="input-field py-2 text-sm" />
          <button type="submit" className="btn-primary text-xs px-4 py-2"><Plus className="w-3.5 h-3.5" /> Create Batch</button>
        </form>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await postAction({ action: 'ADD_TIMETABLE_SLOT', ...slotForm });
          }}
          className="card p-5 space-y-3"
        >
          <h2 className="font-display font-bold text-sm text-gray-900 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-brand-600" /> Add Timetable Slot (Conflict Checked)
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <select required value={slotForm.batchId} onChange={(e) => setSlotForm({ ...slotForm, batchId: e.target.value })} className="input-field py-2 text-xs">
              <option value="">Select Batch...</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select value={slotForm.dayOfWeek} onChange={(e) => setSlotForm({ ...slotForm, dayOfWeek: Number(e.target.value) })} className="input-field py-2 text-xs">
              {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d, i) => (
                <option key={d} value={i + 1}>{d}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input type="time" required value={slotForm.startTime} onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })} className="input-field py-2 text-xs" />
            <input type="time" required min={slotForm.startTime} value={slotForm.endTime} onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })} className="input-field py-2 text-xs" />
            <input required value={slotForm.subjectName} onChange={(e) => setSlotForm({ ...slotForm, subjectName: e.target.value })} placeholder="Subject" className="input-field py-2 text-xs" />
          </div>
          <button type="submit" className="btn-secondary text-xs px-4 py-2">Add Slot</button>
        </form>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await postAction({ action: 'ALLOCATE_STUDENT', ...alloc });
          }}
          className="card p-5 space-y-3"
        >
          <h2 className="font-display font-bold text-sm text-gray-900">Allocate Student to Batch</h2>
          <select required value={alloc.batchId} onChange={(e) => setAlloc({ ...alloc, batchId: e.target.value })} className="input-field py-2 text-xs">
            <option value="">Select Batch...</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.students.length}/{b.capacity})</option>)}
          </select>
          <select required value={alloc.studentId} onChange={(e) => setAlloc({ ...alloc, studentId: e.target.value })} className="input-field py-2 text-xs">
            <option value="">Select Student...</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.user.firstName} {s.user.lastName}</option>)}
          </select>
          <button type="submit" className="btn-secondary text-xs px-4 py-2">Allocate Student</button>
        </form>
      </div>

      <div className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900">Active Tuition Programmes ({programmes.length}) &amp; Batches ({batches.length})</h2>
        <div className="grid md:grid-cols-2 gap-3 text-xs">
          {batches.map((b) => (
            <div key={b.id} className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="font-bold text-gray-900">{b.name} ({b.code}) · {b.mode}</p>
              <p className="text-gray-500">{b.scheduleText} · {b.students.length}/{b.capacity} students</p>
              {b.timetable.length > 0 && (
                <p className="text-brand-700">{b.timetable.length} timetable slot(s) configured</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
