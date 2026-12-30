'use client';

import { useState } from 'react';
import { formatDateTime } from '@/lib/dates';
import type { Post } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

type Row = Post & { canDelete: boolean };
interface Data { posts: Row[]; groups: { id: string; name: string }[]; moderator: boolean }

function Thread({ post, moderator, busy, send }: { post: Row; moderator: boolean; busy: boolean; send: (body: object, done: string) => Promise<boolean> }) {
  const [reply, setReply] = useState('');
  return (
    <details className="card p-4 text-sm">
      <summary className="cursor-pointer font-bold text-gray-900">{post.title} <span className="text-xs font-normal text-gray-500">{post.groupName} · {post.authorName}{post.staff && ' (teacher)'} · {post.replies.length} replies</span></summary>
      <div className="mt-2 space-y-2">
        <p className="whitespace-pre-line text-gray-800">{post.body}</p>
        {post.replies.map((r, i) => (
          <div key={i} className={`rounded-xl p-3 ${r.staff ? 'bg-brand-50' : 'bg-slate-50'}`}>
            <p className="text-xs text-gray-500">{r.authorName}{r.staff && ' (teacher)'} · {formatDateTime(r.at)}</p>
            <p className="whitespace-pre-line text-gray-800">{r.body}</p>
            {moderator && <button type="button" onClick={() => window.confirm('Remove this reply?') && send({ action: 'DELETE_REPLY', id: post.id, index: i }, 'Removed.')} className="text-xs font-semibold text-red-600 hover:underline">Remove</button>}
          </div>
        ))}
        <form onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'REPLY', id: post.id, body: reply }, 'Reply posted.')) setReply(''); }} className="flex flex-wrap gap-2">
          <input required minLength={2} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply" aria-label="Reply" className="input-field min-w-[180px] flex-1" />
          <button disabled={busy} className="btn-primary px-4 py-2 text-xs">Reply</button>
        </form>
        {post.canDelete && <button type="button" onClick={() => window.confirm('Delete this post and its replies?') && send({ action: 'DELETE', id: post.id }, 'Deleted.')} className="text-xs font-semibold text-red-600 hover:underline">Delete post</button>}
      </div>
    </details>
  );
}

export default function ForumDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/forum');
  const [form, setForm] = useState({ group: '', title: '', body: '' });

  return (
    <Frame title="Class Forum" subtitle="Discuss lessons with your class. Teachers can remove posts." notice={notice} loading={!data}>
      {data && data.groups.length > 0 && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'POST', ...form }, 'Posted.')) setForm({ ...form, title: '', body: '' }); }} className="card space-y-3 p-4">
          <select required value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })} aria-label="Class" className="input-field">
            <option value="">Choose a course or batch</option>
            {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <input required minLength={3} maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title" aria-label="Title" className="input-field" />
          <textarea required minLength={3} maxLength={2000} rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Message" aria-label="Message" className="input-field" />
          <button disabled={busy} className="btn-primary px-4 py-2 text-sm">Post</button>
        </form>
      )}
      {!data?.posts.length ? <Empty>{data?.groups.length ? 'No posts yet.' : 'The forum opens once you are in a course or batch.'}</Empty> : data.posts.map((p) => <Thread key={p.id} post={p} moderator={data.moderator} busy={busy} send={send} />)}
    </Frame>
  );
}
