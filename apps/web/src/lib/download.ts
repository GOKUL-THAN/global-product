import { session } from './api';
export async function downloadCsv(path: string, filename: string) {
  const res = await fetch((process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000') + path, { headers: { Authorization: `Bearer ${session.access}` } });
  if (!res.ok) throw new Error('Download failed');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
}
export const downloadFile = downloadCsv; // same authenticated blob download, any file type
