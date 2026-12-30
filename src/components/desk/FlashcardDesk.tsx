'use client';

import { useState } from 'react';
import type { Deck } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

type Row = Deck & { canDelete: boolean };
interface Data { decks: Row[]; groups: { id: string; name: string }[]; isStudent: boolean }

function Study({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const [queue, setQueue] = useState(deck.cards);
  const [flipped, setFlipped] = useState(false);
  const card = queue[0];
  const next = (knew: boolean) => {
    // A card you did not know comes round again.
    setQueue((q) => (knew ? q.slice(1) : [...q.slice(1), q[0]]));
    setFlipped(false);
  };

  return (
    <div className="card space-y-3 p-5 text-center">
      <p className="text-xs text-gray-500">{deck.title} · {queue.length} left</p>
      {card ? (
        <>
          <button type="button" onClick={() => setFlipped(!flipped)} className="min-h-[140px] w-full whitespace-pre-line rounded-2xl border border-gray-200 p-6 text-lg font-semibold text-gray-900">
            {flipped ? card.back : card.front}
          </button>
          {flipped ? (
            <div className="flex justify-center gap-3">
              <button type="button" onClick={() => next(false)} className="btn-secondary px-4 py-2 text-sm">Ask me again</button>
              <button type="button" onClick={() => next(true)} className="btn-primary px-4 py-2 text-sm">I knew it</button>
            </div>
          ) : <p className="text-xs text-gray-400">Tap the card to see the answer.</p>}
        </>
      ) : <p className="py-8 font-bold text-emerald-700">All cards done. Well done!</p>}
      <button type="button" onClick={onClose} className="text-xs font-semibold text-gray-500 hover:underline">Close</button>
    </div>
  );
}

export default function FlashcardDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/flashcards');
  const [form, setForm] = useState({ title: '', group: '', cards: '' });
  const [studying, setStudying] = useState<Deck | null>(null);

  return (
    <Frame title="Flashcards" subtitle="Quick revision cards." notice={notice} loading={!data}>
      {studying ? <Study deck={studying} onClose={() => setStudying(null)} /> : (
        <>
          <form onSubmit={async (e) => { e.preventDefault(); if (await send(form, 'Deck saved.')) setForm({ ...form, title: '', cards: '' }); }} className="card space-y-3 p-4">
            <input required minLength={2} maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Deck title" aria-label="Deck title" className="input-field" />
            {data && !data.isStudent && (
              <select required value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })} aria-label="Class" className="input-field">
                <option value="">Choose a course or batch</option>
                {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            )}
            <textarea required rows={4} value={form.cards} onChange={(e) => setForm({ ...form, cards: e.target.value })} placeholder={'One card per line: question | answer\nSI unit of force | newton'} aria-label="Cards" className="input-field" />
            <button disabled={busy} className="btn-primary px-4 py-2 text-sm">Save deck</button>
          </form>

          {!data?.decks.length ? <Empty>No decks yet.</Empty> : (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.decks.map((d) => (
                <div key={d.id} className="card p-4 text-sm">
                  <p className="font-bold text-gray-900">{d.title}</p>
                  <p className="text-xs text-gray-500">{d.cards.length} cards · {d.groupName} · {d.ownerName}</p>
                  <div className="mt-2 flex gap-3">
                    <button type="button" onClick={() => setStudying(d)} className="btn-primary px-4 py-1.5 text-xs">Study</button>
                    {d.canDelete && <button type="button" onClick={() => window.confirm('Delete this deck?') && send({ id: d.id }, 'Deleted.', 'DELETE')} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Frame>
  );
}
