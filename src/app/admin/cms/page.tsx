'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useEffect, useState } from 'react';
import { Plus, Megaphone, Sparkles, GraduationCap } from 'lucide-react';

export default function AdminCmsPage() {
  const [cmsTitle, setCmsTitle] = useState('');
  const [cmsBody, setCmsBody] = useState('');
  const [cmsHref, setCmsHref] = useState('/admissions');
  const [cmsStatus, setCmsStatus] = useState<'PUBLISHED' | 'DRAFT'>('PUBLISHED');

  const [actForm, setActForm] = useState({ title: '', category: 'CODING', description: '', scheduleText: '', location: 'Perumbakkam Centre / Online' });
  const [colForm, setColForm] = useState({ name: '', type: 'ENGINEERING', location: '', officialWebsite: '', description: '', entranceExams: 'JEE Main' });

  const [cmsItems, setCmsItems] = useState<{ id: string; slug: string; title: string; status: string }[]>([]);
  const [activities, setActivities] = useState<{ id: string; title: string; category: string }[]>([]);
  const [institutions, setInstitutions] = useState<{ id: string; name: string; type: string }[]>([]);

  const load = async () => {
    const res = await fetch('/api/admin/cms');
    if (res.ok) {
      const data = await res.json();
      setCmsItems(data.cmsItems || []);
      setActivities(data.activities || []);
      setInstitutions(data.institutions || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/cms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'UPSERT_CMS',
        slug: 'home-announcement-banner',
        sectionKey: 'HOME_ANNOUNCEMENT',
        title: cmsTitle,
        status: cmsStatus,
        content: { body: cmsBody, ctaHref: cmsHref, ctaLabel: 'Explore Admissions' },
      }),
    });
    if (res.ok) load();
  };

  const createActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/cms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_ACTIVITY', ...actForm }),
    });
    if (res.ok) {
      setActForm({ title: '', category: 'CODING', description: '', scheduleText: '', location: 'Perumbakkam Centre / Online' });
      load();
    }
  };

  const createInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/cms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_INSTITUTION',
        ...colForm,
        entranceExams: colForm.entranceExams.split(',').map((s) => s.trim()).filter(Boolean),
        coursesOffered: ['B.Tech', 'UG / PG'],
      }),
    });
    if (res.ok) {
      setColForm({ name: '', type: 'ENGINEERING', location: '', officialWebsite: '', description: '', entranceExams: 'JEE Main' });
      load();
    }
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">CMS, Activities &amp; College Guide Manager</h1>
        <p className="text-sm text-gray-500 mt-1">Manage homepage announcements (with revision history), curricular activities, and institutions.</p>
      </div>

      <form onSubmit={saveAnnouncement} className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900 flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-brand-600" /> Homepage Announcement Banner (Draft / Publish)
        </h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <input required value={cmsTitle} onChange={(e) => setCmsTitle(e.target.value)} placeholder="Banner headline" className="input-field py-2 text-sm" />
          <input value={cmsBody} onChange={(e) => setCmsBody(e.target.value)} placeholder="Supporting message" className="input-field py-2 text-sm" />
          <div className="flex gap-2">
            <select value={cmsStatus} onChange={(e) => setCmsStatus(e.target.value as 'PUBLISHED' | 'DRAFT')} className="input-field py-2 text-xs">
              <option value="PUBLISHED">PUBLISHED</option>
              <option value="DRAFT">DRAFT</option>
            </select>
            <button type="submit" className="btn-primary py-2 px-4 text-xs shrink-0">Save Banner</button>
          </div>
        </div>
        {cmsItems.length > 0 && (
          <p className="text-xs text-gray-500">Active CMS blocks: {cmsItems.map((c) => `${c.title} (${c.status})`).join(', ')}</p>
        )}
      </form>

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={createActivity} className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-gray-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" /> Publish Curricular Activity ({activities.length})
          </h2>
          <input required value={actForm.title} onChange={(e) => setActForm({ ...actForm, title: e.target.value })} placeholder="Activity title" className="input-field py-2 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <select value={actForm.category} onChange={(e) => setActForm({ ...actForm, category: e.target.value })} className="input-field py-2 text-xs">
              {['SCIENCE_EXHIBITION', 'MATH_COMPETITION', 'DEBATE', 'QUIZ', 'CODING', 'ROBOTICS', 'WORKSHOP', 'CLUB'].map((c) => (
                <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <input value={actForm.scheduleText} onChange={(e) => setActForm({ ...actForm, scheduleText: e.target.value })} placeholder="Schedule (e.g. Saturdays 4 PM)" className="input-field py-2 text-xs" />
          </div>
          <textarea required rows={2} value={actForm.description} onChange={(e) => setActForm({ ...actForm, description: e.target.value })} placeholder="Activity description" className="input-field py-2 text-xs" />
          <button type="submit" className="btn-primary text-xs px-4 py-2"><Plus className="w-3.5 h-3.5" /> Publish Activity</button>
        </form>

        <form onSubmit={createInstitution} className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-gray-900 flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-blue-600" /> Add College / Institution ({institutions.length})
          </h2>
          <input required value={colForm.name} onChange={(e) => setColForm({ ...colForm, name: e.target.value })} placeholder="Institution name" className="input-field py-2 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <select value={colForm.type} onChange={(e) => setColForm({ ...colForm, type: e.target.value })} className="input-field py-2 text-xs">
              <option value="ENGINEERING">ENGINEERING</option>
              <option value="MEDICAL">MEDICAL</option>
              <option value="UNIVERSITY">UNIVERSITY</option>
              <option value="COLLEGE">COLLEGE</option>
            </select>
            <input value={colForm.location} onChange={(e) => setColForm({ ...colForm, location: e.target.value })} placeholder="City, State" className="input-field py-2 text-xs" />
          </div>
          <input type="url" value={colForm.officialWebsite} onChange={(e) => setColForm({ ...colForm, officialWebsite: e.target.value })} placeholder="Official website URL" className="input-field py-2 text-xs" />
          <input value={colForm.description} onChange={(e) => setColForm({ ...colForm, description: e.target.value })} placeholder="Short verified description" className="input-field py-2 text-xs" />
          <button type="submit" className="btn-secondary text-xs px-4 py-2"><Plus className="w-3.5 h-3.5" /> Add Institution</button>
        </form>
      </div>
    </div>
  );
}
