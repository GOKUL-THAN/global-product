'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';

interface Preference { channel: string; category: string; enabled: boolean }

// In-app notices are the only kind the portal sends.
const CATEGORIES = [['ACADEMIC', 'Classes, tests, results and announcements'], ['PAYMENT', 'Fees and payments']];

export default function NotificationPreferences() {
  const [off, setOff] = useState<string[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ preferences: Preference[] }>('/api/notifications').then((res) => {
      if (res.ok) setOff(res.data.preferences.filter((p) => p.channel === 'IN_APP' && !p.enabled).map((p) => p.category));
    });
  }, []);

  if (!off) return null;

  const toggle = async (category: string, enabled: boolean) => {
    setError('');
    const res = await apiRequest('/api/notifications', 'PATCH', { preference: { channel: 'IN_APP', category, enabled } });
    if (!res.ok) return setError(res.error);
    setOff(enabled ? off.filter((c) => c !== category) : [...off, category]);
  };

  return (
    <div className="card p-4">
      <h2 className="text-sm font-bold text-gray-900">What you are notified about</h2>
      {CATEGORIES.map(([category, label]) => (
        <label key={category} className="mt-2 flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={!off.includes(category)} onChange={(e) => toggle(category, e.target.checked)} /> {label}
        </label>
      ))}
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
