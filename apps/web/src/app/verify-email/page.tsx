'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { post } from '@/lib/api';
import { errMsg, Loading } from '@/components/ui';
import { BackToLogin, Card } from '../public-card';

function Inner() {
  const token = useSearchParams().get('token');
  const [state, setState] = useState<'working' | 'ok' | string>(token ? 'working' : 'This link is missing its token.');
  useEffect(() => { if (token) post('/auth/verify-email', { token }, false).then(() => setState('ok')).catch((e) => setState(errMsg(e))); }, [token]);
  return <Card title="Email verification">
    {state === 'working' ? <Loading>Verifying…</Loading> : state === 'ok' ? <p role="status" className="text-success">Your email is verified. Thank you!</p> : <p role="alert" className="text-danger">{state}</p>}
    <BackToLogin /></Card>;
}
export default function P() { return <Suspense><Inner /></Suspense>; }
