/** Shown the moment a portal link is clicked, while the server fetches the page. */
export default function PortalLoading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse space-y-6" role="status" aria-label="Loading">
      <div className="h-28 rounded-2xl bg-gray-200" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 rounded-2xl bg-gray-200" />)}
      </div>
      <div className="h-56 rounded-2xl bg-gray-200" />
    </div>
  );
}
