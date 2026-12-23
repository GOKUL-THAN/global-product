'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inr, inputCls, useList } from '@/components/ui';

export default function CashFlow() {
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const qs = new URLSearchParams({ ...(from && { from }), ...(to && { to }) }).toString();
  const { data: d, error } = useList<any>(() => api(`/books/reports/cash-flow?${qs}`), [from, to]);
  const Row = ({ a, b, bold }: { a: string; b: number; bold?: boolean }) => <tr className={bold ? 'border-t font-semibold' : ''}><td className="py-1">{a}</td><td className="text-right">{inr(b)}</td></tr>;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Cash flow</h1>
      <div className="flex gap-2"><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' max-w-[10rem]'} /><input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' max-w-[10rem]'} /></div>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {d && <div className="max-w-2xl rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200"><p className="text-slate-500">{d.from} to {d.to} · cash and bank accounts</p>
        <table className="w-full"><tbody><Row bold a="Opening balance" b={d.openingPaise} />
          {(['operating', 'financing'] as const).flatMap((g) => [<tr key={g}><td colSpan={2} className="pt-3 font-medium capitalize">{g} activities</td></tr>,
            ...d.items.filter((i: any) => i.activity === g).map((i: any) => <Row key={i.code} a={i.name} b={i.amountPaise} />), <Row key={g + 't'} bold a={`Net from ${g}`} b={g === 'operating' ? d.operatingPaise : d.financingPaise} />])}
          <Row bold a="Net change" b={d.netChangePaise} /><Row bold a="Closing balance" b={d.closingPaise} /></tbody></table></div>}
    </div>
  );
}
