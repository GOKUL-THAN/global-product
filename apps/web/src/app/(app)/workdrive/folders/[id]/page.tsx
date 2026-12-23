'use client';
import { useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import WorkDrivePage from './page';

export default function FolderPage() {
  const { id } = useParams<{ id: string }>(); const r = useRouter();
  useEffect(() => { if (id) r.replace(`/workdrive?folderId=${encodeURIComponent(id)}`); }, [id, r]);
  return <WorkDrivePage />;
}
