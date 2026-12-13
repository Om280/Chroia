import type { MouseEvent } from 'react'
import { api } from '@/lib/api'
import { Icon } from '@/ui/Icon'
import type { Problem } from './errors'

/** Connecting leaves the app for Pinterest, so it is a plain link rather than a route. */
export const Connect = ({ children = 'Connect Pinterest', className = 'btn btn-solid' }: { children?: string; className?: string }) => <a className={className} href={api.pinterest.connectUrl}>{children}</a>

export function Notice({ problem, onRetry, onSetup, onClose }: { problem: Problem; onRetry?: () => void; /** Opens the guided connection, where a plain link to Pinterest can't work yet. */ onSetup?: (e: MouseEvent<HTMLElement>) => void; onClose?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4 border-y border-line px-[var(--gutter)] py-7">
      <div>
        <p className="title text-[22px]">{problem.title}</p>
        <p className="mt-1.5 max-w-[68ch] text-[15px] text-ink-2">{problem.body}</p>
      </div>
      <div className="flex gap-2">
        {problem.action === 'connect' && (onSetup ? <button className="btn btn-solid" onClick={onSetup}>Connect Pinterest</button> : <Connect>Connect again</Connect>)}
        {problem.action === 'retry' && onRetry && <button className="btn" onClick={onRetry}><Icon name="refresh" /> Try again</button>}
        {onClose && <button className="btn btn-quiet" onClick={onClose}>Dismiss</button>}
      </div>
    </div>
  )
}
