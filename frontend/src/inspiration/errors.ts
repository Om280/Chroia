import { ApiError } from '@/lib/api'
import type { Source } from '@/lib/types'

export interface Problem { title: string; body: string; action: 'connect' | 'retry' | 'none' }

const wait = (detail: unknown) => {
  const s = (detail as { retry_after?: number | null } | null)?.retry_after
  if (s == null) return 'Pinterest didn’t say for how long. A few minutes is usually enough.'
  return s < 90 ? `Try again in ${Math.max(1, Math.ceil(s))} seconds.` : `Try again in ${Math.ceil(s / 60)} minutes.`
}

export function problem(code: string, detail?: unknown, message?: string): Problem {
  switch (code) {
    case 'pinterest_not_configured': return { title: 'Pinterest isn’t set up here', body: 'This installation has no Pinterest credentials. Whoever runs it needs to add them before anyone can connect.', action: 'none' }
    case 'pinterest_not_connected': return { title: 'Pinterest isn’t connected', body: 'Connect your account to see your boards.', action: 'connect' }
    case 'pinterest_expired': return { title: 'Your Pinterest connection has expired', body: 'Pinterest ends connections after a while. Connect again to carry on. Your saved palettes are not affected.', action: 'connect' }
    case 'pinterest_denied': return { title: 'Pinterest wasn’t connected', body: 'Access was declined, so nothing was shared. Connect again if you change your mind.', action: 'connect' }
    case 'pinterest_rate_limited': return { title: 'Pinterest is limiting requests', body: wait(detail), action: 'retry' }
    case 'pinterest_restricted': return { title: 'Pinterest hasn’t approved this app for personal accounts', body: 'Pinterest has to approve an app before it can read boards from accounts that aren’t business accounts. Connect a business account, or ask whoever runs this installation to request access from Pinterest.', action: 'connect' }
    case 'pinterest_unavailable': return { title: 'Pinterest isn’t answering', body: 'The problem is on the way to Pinterest, not with your account. Try again in a moment.', action: 'retry' }
    case 'pinterest_images_unavailable': return { title: 'None of these pictures could be read', body: 'Pinterest listed the Pins but their pictures didn’t load. Try again, or choose other Pins.', action: 'retry' }
    case 'pinterest_bad_app': return { title: 'Pinterest didn’t accept this id and secret key', body: 'Check the app id, then copy the secret key again from your app’s page.', action: 'none' }
    case 'pinterest_setup_closed': return { title: 'Pinterest can’t be set up from here', body: 'Keys can only be added on the computer that runs CHROIA, and only if that installation doesn’t already have its own.', action: 'none' }
    case 'not_found': return { title: 'That isn’t on Pinterest any more', body: 'It may have been deleted or made secret. Go back and choose another.', action: 'none' }
    default: return { title: 'That didn’t work', body: message ?? 'Something went wrong. Try again.', action: 'retry' }
  }
}
export const problemOf = (e: unknown) => (e instanceof ApiError ? problem(e.code, e.detail, e.message) : problem('unknown'))

const pins = (n: number) => `${n} ${n === 1 ? 'Pin' : 'Pins'}`
/** What was really read, including what was not. */
export function usage(p: NonNullable<Source['pinterest']>): string[] {
  return [
    `Composed from ${pins(p.used)}.`,
    ...(p.failed ? [`${pins(p.failed)} couldn’t be read and ${p.failed === 1 ? 'was' : 'were'} left out.`] : []),
    ...(p.truncated ? [`${p.available == null ? 'The board holds more' : `The board holds ${pins(p.available)}`}. CHROIA reads the first 120.`] : []),
  ]
}
