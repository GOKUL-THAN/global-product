export default async function () {
  await (globalThis as any).__fakeS3?.close();
}
