'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useCallback, useEffect, useState } from 'react';
import { Phone, Mail, CheckCircle2, Plus, Search, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { enquirySourceLabel, ENQUIRY_STATUSES, ENQUIRY_STATUS_STYLES } from '@/lib/enquiry-status';
import { classifyEnquiry, ENQUIRY_CLASSIFICATIONS, type EnquiryClassification } from '@/lib/enquiry-classification';

interface EnquiryItem {
  id: string;
  referenceNo: string;
  name: string;
  email: string | null;
  phone: string | null;
  interest: string | null;
  classification: EnquiryClassification | null;
  source: string | null;
  message: string | null;
  status: string;
  notes: string | null;
  createdAt: string;
  handler: { firstName: string; lastName: string } | null;
  followUps: { id: string; stage: string; note: string; createdAt: string; author: { firstName: string } }[];
}

interface ApplicationItem {
  id: string;
  applicationNo: string;
  studentName: string;
  email: string;
  phone: string;
  programme: string;
  learningMode: string;
  documentsVerified: boolean;
  status: string;
}

export default function AdminEnquiriesPage() {
  const [enquiries, setEnquiries] = useState<EnquiryItem[]>([]);
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [batches, setBatches] = useState<{ id: string; name: string; code: string }[]>([]);
  const [selectedBatch, setSelectedBatch] = useState<Record<string, string>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [classificationError, setClassificationError] = useState('');

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), ...(status ? { status } : {}), ...(query.trim() ? { q: query.trim() } : {}) });
    const res = await fetch(`/api/admin/admissions?${params}`).catch(() => null);
    setLoading(false);
    setLoadError(res?.ok ? '' : 'Could not load enquiries. Refresh the page to try again.');
    if (res?.ok) {
      const data = await res.json();
      setEnquiries(data.enquiries || []);
      setTotal(data.total ?? 0);
      setPages(data.pages ?? 1);
      setCounts(data.counts ?? {});
      setApplications(data.applications || []);
      setBatches(data.batches || []);
      setIsSuperAdmin(data.userRole === 'SUPER_ADMIN');
    }
  }, [page, status, query]);

  // Reload on filter changes (typing is debounced) and every minute for new enquiries.
  useEffect(() => {
    const wait = setTimeout(load, 300);
    const refresh = setInterval(load, 60_000);
    return () => { clearTimeout(wait); clearInterval(refresh); };
  }, [load]);

  const updateStatus = async (id: string, status: string) => {
    await adminFetch(`/api/admin/enquiries/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    load();
  };

  const updateClassification = async (id: string, classification: EnquiryClassification) => {
    setClassificationError('');
    try {
      const response = await adminFetch(`/api/admin/enquiries/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classification }),
      });
      if (!response.ok) {
        const data = await response.json();
        setClassificationError(data.error || 'Could not update enquiry classification.');
        return;
      }
      await load();
    } catch {
      setClassificationError('Could not update enquiry classification. Check your connection and try again.');
    }
  };

  const addFollowUp = async (enq: EnquiryItem) => {
    const note = noteMap[enq.id]?.trim();
    if (!note) return;
    const res = await adminFetch('/api/admin/admissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ADD_FOLLOWUP',
        enquiryId: enq.id,
        stage: enq.status === 'NEW' ? 'FOLLOW_UP' : enq.status,
        note,
      }),
    });
    if (!res.ok) return;
    setNoteMap((prev) => ({ ...prev, [enq.id]: '' }));
    load();
  };

  const convertToApplication = async (enq: EnquiryItem) => {
    await adminFetch('/api/admin/admissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_APPLICATION',
        enquiryId: enq.id,
        studentName: enq.name,
        email: enq.email || `${enq.referenceNo}@pending.local`,
        phone: enq.phone || '0000000000',
        programme: enq.interest || 'General Tuition',
      }),
    });
    load();
  };

  const updateAppStatus = async (applicationId: string, status: string, documentsVerified?: boolean) => {
    await adminFetch('/api/admin/admissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_APPLICATION', applicationId, status, documentsVerified }),
    });
    load();
  };

  const approveAndEnrol = async (applicationId: string) => {
    await adminFetch('/api/admin/admissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'APPROVE_AND_ENROL',
        applicationId,
        batchId: selectedBatch[applicationId] || undefined,
      }),
    });
    load();
  };

  return (
    <div className="max-w-7xl space-y-8">
      <div>
        <h1>Enquiries &amp; Admissions</h1>
        <p className="admin-subtitle">Every enquiry sent from the website forms, newest first.</p>
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {['', ...ENQUIRY_STATUSES].map((st) => (
            <button key={st || 'ALL'} type="button" onClick={() => { setStatus(st); setPage(1); }} className={`admin-chip ${status === st ? 'admin-chip-active' : ''}`}>
              {st ? st.replace(/_/g, ' ') : 'ALL'} ({st ? counts[st] ?? 0 : Object.values(counts).reduce((sum, n) => sum + n, 0)})
            </button>
          ))}
        </div>
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input type="search" aria-label="Search enquiries" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Search name, phone, email, reference…" className="input-field py-2.5 pl-9 text-sm" />
        </div>

        {loadError && <p role="alert" className="text-sm text-red-600">{loadError}</p>}
        {classificationError && <p role="alert" className="text-sm text-red-600">{classificationError}</p>}
        {!loadError && enquiries.length === 0 && (
          <p className="card p-6 text-sm text-slate-500">{loading ? 'Loading…' : 'No enquiries match.'}</p>
        )}

        {enquiries.map((enq) => (
          <article key={enq.id} className="card p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-bold text-gray-900">
                  {enq.name}
                  <span className={`admin-badge ${ENQUIRY_STATUS_STYLES[enq.status] ?? 'bg-slate-100 text-slate-700'}`}>{enq.status.replace(/_/g, ' ')}</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {new Date(enq.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · {enq.referenceNo} · {enquirySourceLabel(enq.source)}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                  {enq.phone && <a href={`tel:${enq.phone}`} className="flex items-center gap-1 text-blue-700"><Phone className="h-3.5 w-3.5" /> {enq.phone}</a>}
                  {enq.phone && <a href={`https://wa.me/${enq.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-emerald-700"><MessageCircle className="h-3.5 w-3.5" /> WhatsApp</a>}
                  {enq.email && <a href={`mailto:${enq.email}`} className="flex items-center gap-1 text-blue-700"><Mail className="h-3.5 w-3.5" /> {enq.email}</a>}
                  <span>Interest: {enq.interest || 'General'}</span>
                </div>
                {enq.message && <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{enq.message}</p>}
                {enq.notes && <p className="mt-2 text-xs text-amber-700">{enq.notes}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isSuperAdmin ? (
                  <select
                    aria-label={`Classify enquiry from ${enq.name}`}
                    value={enq.classification || classifyEnquiry(enq)}
                    onChange={(event) => {
                      const selected = ENQUIRY_CLASSIFICATIONS.find(({ value }) => value === event.target.value);
                      if (selected) updateClassification(enq.id, selected.value);
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  >
                    {ENQUIRY_CLASSIFICATIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                ) : (
                  <span className="text-xs text-slate-500">{ENQUIRY_CLASSIFICATIONS.find(({ value }) => value === (enq.classification || classifyEnquiry(enq)))?.label}</span>
                )}
                <select aria-label={`Status of ${enq.name}`} value={enq.status} onChange={(e) => updateStatus(enq.id, e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold">
                  {ENQUIRY_STATUSES.map((st) => <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>)}
                </select>
                <button type="button" onClick={() => convertToApplication(enq)} className="btn-secondary py-1.5 px-3 text-xs">
                  <Plus className="w-3.5 h-3.5" /> Start Admission
                </button>
              </div>
            </div>

            {enq.followUps.length > 0 && (
              <div className="space-y-1 border-l-2 border-blue-200 pl-3 text-xs text-gray-600">
                {enq.followUps.map((f) => <p key={f.id}><strong>{f.author.firstName} ({f.stage}):</strong> {f.note}</p>)}
              </div>
            )}

            <div className="flex gap-2 border-t border-slate-100 pt-3">
              <input value={noteMap[enq.id] || ''} onChange={(e) => setNoteMap((prev) => ({ ...prev, [enq.id]: e.target.value }))} placeholder="Log a follow-up note…" className="input-field flex-1 py-1.5 text-xs" />
              <button type="button" onClick={() => addFollowUp(enq)} className="btn-primary py-1.5 px-4 text-xs">Log Follow-up</button>
            </div>
          </article>
        ))}

        {pages > 1 && (
          <div className="flex items-center justify-between text-sm text-slate-600">
            <span>{total} enquiries · page {page} of {pages}</span>
            <span className="flex gap-2">
              <button type="button" className="admin-icon-btn" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" className="admin-icon-btn" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
            </span>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <h2 className="font-display font-bold text-lg text-gray-900">Admission Applications ({applications.length})</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500 uppercase">
                <th className="text-left px-4 py-3">Applicant</th>
                <th className="text-left px-4 py-3">Programme</th>
                <th className="text-left px-4 py-3">Docs</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Provision &amp; Batch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs">
              {applications.map((app) => (
                <tr key={app.id}>
                  <td className="px-4 py-3">
                    <p className="font-bold text-gray-900">{app.studentName}</p>
                    <p className="text-gray-400">{app.email} · {app.phone}</p>
                  </td>
                  <td className="px-4 py-3">{app.programme} ({app.learningMode})</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => updateAppStatus(app.id, app.status, !app.documentsVerified)}
                      className={`px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1 ${
                        app.documentsVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" /> {app.documentsVerified ? 'Verified' : 'Verify Docs'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={app.status}
                      onChange={(e) => updateAppStatus(app.id, e.target.value)}
                      className="rounded-lg border border-gray-200 px-2 py-1 text-xs"
                    >
                      {['APPLIED', 'COUNSELLING', 'DOCS_VERIFIED', 'APPROVED', 'ENROLLED', 'REJECTED'].map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    {app.status === 'ENROLLED' ? (
                      <span className="text-emerald-700 font-semibold">Enrolled</span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={selectedBatch[app.id] || ''}
                          onChange={(e) => setSelectedBatch((prev) => ({ ...prev, [app.id]: e.target.value }))}
                          className="rounded-lg border border-gray-200 px-2 py-1 text-xs max-w-[130px]"
                        >
                          <option value="">No batch</option>
                          {batches.map((b) => (
                            <option key={b.id} value={b.id}>{b.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => approveAndEnrol(app.id)}
                          className="btn-primary py-1 px-2.5 text-[11px]"
                        >
                          Approve &amp; Enrol
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
