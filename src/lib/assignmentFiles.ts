import prisma from '@/lib/db';

/** A teacher's files for an assignment, and a student's uploaded work. */
export const assignmentPrefix = (assignmentId: string) => `assignment-${assignmentId}`;
export const submissionPrefix = (userId: string) => `submission-${userId}`;
export const PRIVATE_PREFIXES = ['assignment-', 'submission-', 'resource-'];
export const fileUrlFor = (id: string) => `/api/files/${id}`;

/** The files attached to each of these assignments. */
export async function attachmentsFor(ids: string[]): Promise<Map<string, { url: string; name: string }[]>> {
  const found = new Map<string, { url: string; name: string }[]>();
  if (!ids.length) return found;
  const assets = await prisma.uploadedAsset.findMany({
    where: { OR: ids.map((id) => ({ filename: { startsWith: `${assignmentPrefix(id)}~` } })) },
    select: { id: true, filename: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const asset of assets) {
    const [prefix, ...rest] = asset.filename.split('~');
    const assignmentId = prefix.slice('assignment-'.length);
    found.set(assignmentId, [...(found.get(assignmentId) ?? []), { url: fileUrlFor(asset.id), name: rest.join('~') }]);
  }
  return found;
}
