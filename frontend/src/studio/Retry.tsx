export const Retry = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <p role="alert" className="flex items-center justify-between gap-3 border-l-2 border-ink py-1 pl-3 text-ink-2">
    <span className="min-w-0">{message}</span>
    <button className="btn" onClick={onRetry}>Try again</button>
  </p>
)
