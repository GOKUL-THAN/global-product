'use client';
import { useParams } from 'next/navigation';
import { DocForm } from '@/components/doc-form';
import { ErrorNote } from '@/components/ui';
export default function New() { const { kind } = useParams<{ kind: string }>(); return kind === 'invoices' || kind === 'bills' ? <DocForm kind={kind} /> : <ErrorNote>Unknown document type</ErrorNote>; }
