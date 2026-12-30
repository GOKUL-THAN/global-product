import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import prisma from './db';

/**
 * Small records kept one per SiteConfig row, under "rec.<kind>.<id>", so these features need no
 * database change. The unique key also stops two people taking the same place.
 */
const key = (kind: string, id: string) => `rec.${kind}.${id}`;
export const newId = () => randomUUID();

export async function listRecords<T>(kind: string, idPrefix = ''): Promise<T[]> {
  const rows = await prisma.siteConfig.findMany({ where: { key: { startsWith: key(kind, idPrefix) } } });
  return rows.map((row) => row.value as unknown as T);
}

export async function getRecord<T>(kind: string, id: string): Promise<T | null> {
  const row = await prisma.siteConfig.findUnique({ where: { key: key(kind, id) } });
  return (row?.value as unknown as T) ?? null;
}

/** False if a record with this id already exists. */
export async function addRecord(kind: string, id: string, value: object): Promise<boolean> {
  try {
    await prisma.siteConfig.create({ data: { key: key(kind, id), value: value as Prisma.InputJsonValue } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
    throw error;
  }
}

export async function putRecord(kind: string, id: string, value: object): Promise<void> {
  const json = value as Prisma.InputJsonValue;
  await prisma.siteConfig.upsert({ where: { key: key(kind, id) }, create: { key: key(kind, id), value: json }, update: { value: json } });
}

export async function removeRecord(kind: string, id: string): Promise<void> {
  await prisma.siteConfig.deleteMany({ where: { key: key(kind, id) } });
}
