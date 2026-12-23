export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-subtle px-4">
      <div className="text-center">
        <h1 className="text-6xl font-bold text-ink">404</h1>
        <p className="mt-2 text-xl text-muted">Page not found</p>
        <button
          onClick={() => window.history.back()}
          className="mt-6 inline-flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink-soft shadow-sm hover:bg-subtle"
        >
          <span className="text-muted">←</span> Go back
        </button>
      </div>
    </div>
  );
}
