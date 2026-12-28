/** The file a teacher attached to a question. The kind is carried in the URL. */
export default function QuestionAttachment({ url }: { url: string }) {
  const kind = url.split('?t=')[1];
  if (kind === 'pdf') {
    return <iframe src={`${url}#toolbar=0`} title="Question document" className="w-full h-[65vh] rounded-xl border border-gray-200" />;
  }
  if (kind === 'audio') return <audio controls controlsList="nodownload" src={url} className="w-full" />;
  if (kind === 'video') return <video controls controlsList="nodownload" src={url} className="w-full max-h-[60vh] rounded-xl" />;
  if (kind === 'file') {
    return <a href={url} download className="inline-block text-sm font-semibold text-brand-700 underline">Download the attached file</a>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="Question figure" draggable={false} className="max-w-full max-h-[70vh] rounded-xl border border-gray-200" />
  );
}
