'use client';
import { useParams } from 'next/navigation';
import { DocForm } from '@/components/doc-form';
export default function New() { const { kind } = useParams<{ kind: string }>(); return kind === 'invoices' || kind === 'bills' ? <DocForm kind={kind} /> : <p role="alert">Unknown document type</p>; }
