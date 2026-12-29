'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn2, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

type Col = [string, (r: any) => React.ReactNode];
const money = (k: string) => (r: any) => inr(r[k]);

const TABS: { key: string; label: string; product: string; path: string; empty: string; cols: Col[] }[] = [
  { key: 'cash', label: 'Cash forecast', product: 'books', path: '/insights/cash-flow', empty: '', cols: [['Week starting', (r) => r.weekStarting], ['Money in', money('inPaise')], ['Money out', money('outPaise')], ['Balance', (r) => <span className={r.balancePaise < 0 ? 'font-semibold text-danger' : ''}>{inr(r.balancePaise)}</span>]] },
  { key: 'late', label: 'Payment risk', product: 'books', path: '/insights/late-payments', empty: 'No unpaid invoices', cols: [['Invoice', (r) => <Link className="text-accent-text" href={`/books/invoices/${r.id}`}>{r.number ?? 'Invoice'}</Link>], ['Customer', (r) => r.customer], ['Due', (r) => r.dueDate], ['Outstanding', money('outstandingPaise')], ['Risk', (r) => r.risk], ['Why', (r) => r.why]] },
  { key: 'restock', label: 'Restock', product: 'inventory', path: '/insights/restock', empty: 'Nothing needs ordering', cols: [['Product', (r) => `${r.sku} ${r.name}`], ['On hand', (r) => r.onHand], ['Days left', (r) => r.daysLeft ?? '—'], ['Suggested order', (r) => r.suggestedQty], ['Why', (r) => r.why]] },
  { key: 'deals', label: 'Deal likelihood', product: 'crm', path: '/insights/deals', empty: 'No open deals', cols: [['Deal', (r) => <Link className="text-accent-text" href={`/crm/deals/${r.id}`}>{r.name}</Link>], ['Stage', (r) => r.stage], ['Amount', money('amountPaise')], ['Likelihood', (r) => `${r.likelihood}%`], ['Weighted', money('weightedPaise')], ['Why', (r) => r.why]] },
  { key: 'churn', label: 'Churn risk', product: 'billing', path: '/insights/churn', empty: 'No subscription shows a warning sign', cols: [['Subscription', (r) => r.code], ['Customer', (r) => r.customer], ['Plan', (r) => r.plan], ['Score', (r) => r.score], ['Why', (r) => r.why]] },
  { key: 'checks', label: 'Things to check', product: 'books', path: '/insights/anomalies', empty: 'No likely duplicates or unusual bills found', cols: [['Kind', (r) => <Link className="text-accent-text" href={r.href}>{r.kind}</Link>], ['Detail', (r) => r.detail]] },
];

export default function Insights() {
  const me = useMe();
  const tabs = TABS.filter((t) => me.products.some((p) => p.key === t.product) && me.permissions.includes(`${t.product}.read`));
  const [key, setKey] = useState('');
  const tab = tabs.find((t) => t.key === key) ?? tabs[0];
  const { data, error } = useList<{ key: string; body: any } | null>(async () => (tab ? { key: tab.key, body: await api(tab.path) } : null), [tab?.key]);
  if (!tab) return <p className="text-faint">Insights needs access to Books, Inventory, CRM or Billing.</p>;
  const body = data?.key === tab.key ? data.body : null; // never the previous tab's rows under this tab's columns
  const rows: any[] | null = body ? (tab.key === 'cash' ? body.weeks : body) : null;
  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-semibold">Insights</h1><p className="text-sm text-faint">Estimates worked out from your own records with simple rules. Check them before acting.</p></div>
      <div role="tablist" className="flex flex-wrap gap-2">{tabs.map((t) => <button key={t.key} role="tab" aria-selected={t.key === tab.key} className={`${btn2} ${t.key === tab.key ? 'bg-accent-soft font-medium text-accent-text' : ''}`} onClick={() => setKey(t.key)}>{t.label}</button>)}</div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {tab.key === 'cash' && body && <p className="text-sm">Bank and cash today: <b>{inr(body.openingPaise)}</b> · Lowest point ahead: <b className={body.lowestPaise < 0 ? 'text-danger' : ''}>{inr(body.lowestPaise)}</b></p>}
      {!rows && !error && <p className="text-faint">Loading…</p>}
      {rows && !rows.length && <p className="text-faint">{tab.empty}</p>}
      {rows && rows.length > 0 && <div className="overflow-x-auto rounded-lg bg-surface ring-1 ring-line"><table className="w-full text-sm">
        <thead><tr className="border-b text-left text-faint">{tab.cols.map(([h]) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id ?? i} className="border-b border-line">{tab.cols.map(([h, cell]) => <td key={h} className="px-3 py-2 align-top">{cell(r)}</td>)}</tr>)}</tbody></table></div>}
      {tab.key === 'cash' && body && <ul className="list-disc pl-5 text-xs text-faint">{body.assumptions.map((a: string) => <li key={a}>{a}</li>)}</ul>}
    </div>
  );
}
