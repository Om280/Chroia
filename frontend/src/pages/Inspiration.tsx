import { AnimatePresence, useReducedMotion } from 'framer-motion'
import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import { useSearchParams } from 'react-router'
import { problem, problemOf, type Problem } from '@/inspiration/errors'
import { Gallery } from '@/inspiration/Gallery'
import { Connect, Notice } from '@/inspiration/Notice'
import { Setup } from '@/inspiration/Setup'
import { Welcome } from '@/inspiration/Welcome'
import { api, getSession } from '@/lib/api'
import type { PinterestStatus } from '@/lib/types'
import { Kinetic } from '@/ui/Kinetic'
import { ConfirmButton } from '@/ui/controls'
import { toast, toastError } from '@/ui/toast'

const RUNNER = 'Whoever runs this installation can connect Pinterest with environment variables. The README explains how.'

export default function Inspiration() {
  const reduced = useReducedMotion()
  const [params, setParams] = useSearchParams()
  // What Pinterest's approval page came back with, read once before it leaves the address.
  const [back, setBack] = useState(() => params.get('pinterest'))
  const [status, setStatus] = useState<PinterestStatus | null>(null)
  const [failed, setFailed] = useState<Problem | null>(null)
  const [setup, setSetup] = useState(false)
  const [appId, setAppId] = useState('')
  const [pictures, setPictures] = useState<string[] | null>(null)
  const closeSetup = useCallback(() => setSetup(false), [])
  const done = useCallback(() => setBack(null), [])

  const load = (refresh: boolean) => {
    setFailed(null)
    return getSession(refresh).then((s) => { setStatus(s.pinterest); return s.pinterest }, (e) => setFailed(problemOf(e)))
  }
  useEffect(() => {
    void load(!!back).then((s) => { if (back === 'connected' && reduced && s?.connected) toast('Pinterest is connected') })
    if (back) setParams((p) => { p.delete('pinterest'); return p }, { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const accept = (s: PinterestStatus) => {
    setStatus(s)
    void getSession(true).catch(() => {})
  }
  const disconnect = async () => {
    try {
      accept(await api.pinterest.disconnect())
      setPictures(null)
      setParams({}, { replace: true })
      toast('Pinterest is disconnected')
    } catch (e) { toastError(e) }
  }
  const forget = async () => {
    try {
      accept(await api.pinterest.forgetSetup())
      setBack(null)
      toast('That Pinterest app is forgotten')
    } catch (e) { toastError(e) }
  }
  // Safari doesn't focus a clicked button, and closing hands focus back to whatever had it.
  const openSetup = status?.setup === 'needed' ? (e: MouseEvent<HTMLElement>) => { e.currentTarget.focus(); setSetup(true) } : undefined
  const notice = back && back !== 'connected' && status ? problem(back) : null
  const gallery = status?.mode === 'sample' || (status?.mode === 'live' && status.connected)
  const header = (
    <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-2 px-[var(--gutter)] pb-3 pt-5">
      <h1 className="display -ml-[0.05em] text-[clamp(44px,18.6vw,400px)] !leading-[0.86]"><Kinetic text="Inspiration" /></h1>
      {status?.mode === 'live' && status.connected && (
        <div className="flex items-center gap-3 text-ink-2">
          <p>{status.username ? `Connected as ${status.username}` : 'Connected to Pinterest'}</p>
          <ConfirmButton className="btn" confirm="Disconnect Pinterest?" onConfirm={() => void disconnect()}>Disconnect</ConfirmButton>
        </div>
      )}
    </header>
  )
  return (
    <div className="min-h-dvh pt-[var(--nav-h)]">
      {status?.mode === 'sample' && (
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-10 gap-y-3 bg-bg px-[var(--gutter)] py-3 text-[15px]">
          <p className="max-w-[90ch] text-ink-2"><span className="font-[550] text-ink">Sample boards.</span> CC0 artworks from The Met, not a Pinterest account. {!openSetup && RUNNER}</p>
          {openSetup && !notice && <button className="btn btn-solid btn-lg w-full sm:w-auto" onClick={openSetup}>Connect Pinterest</button>}
        </div>
      )}
      {notice && <Notice problem={openSetup ? { ...notice, ...(back === 'pinterest_not_configured' && { body: 'It needs the id and secret key of a Pinterest app first.' }), action: 'connect' } : { ...notice, action: status!.mode === 'live' ? 'connect' : 'none' }} onSetup={openSetup} onClose={done} />}

      {!gallery && header}
      {failed && <Notice problem={failed} onRetry={() => void load(true)} />}
      {!status && !failed && <div role="status" aria-label="Loading" className="grid gap-5 px-[var(--gutter)] sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="aspect-[3/2] animate-pulse bg-sunken" />)}</div>}
      {gallery && <Gallery header={header} onPictures={setPictures} />}
      {status?.mode === 'live' && !status.connected && (
        <section className="grid gap-x-16 gap-y-10 border-t border-line px-[var(--gutter)] pb-20 pt-10 lg:grid-cols-2">
          <div>
            <h2 className="title max-w-[16em] text-[clamp(28px,3.4vw,48px)]">Turn a board into one palette</h2>
            <p className="mb-8 mt-4 max-w-[52ch] text-[17px] text-ink-2">Connect Pinterest to see your boards here, choose the Pins that matter and compose a palette from all of them together.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Connect className="btn btn-solid btn-lg" />
              {status.setup === 'saved' && <ConfirmButton className="btn btn-quiet !h-12" confirm="Forget this app for everyone here?" onConfirm={() => void forget()}>Use a different app</ConfirmButton>}
            </div>
          </div>
          <dl className="grid content-start text-[15px]">
            {[
              ['What CHROIA asks for', 'Read-only access to your boards, your Pins and your username.'],
              ['What it never does', 'It can’t post, save, change or delete anything on Pinterest.'],
              ['What is kept', 'The colours it finds and the ids of the Pins used. Pictures, titles and links are not stored.'],
              ['How to leave', 'Disconnect here at any time. The connection is deleted at once.'],
            ].map(([t, d]) => <div key={t} className="grid gap-x-6 gap-y-1 border-t border-line py-4 sm:grid-cols-[170px_minmax(0,1fr)]"><dt className="font-[550]">{t}</dt><dd className="text-ink-2">{d}</dd></div>)}
          </dl>
        </section>
      )}
      {status?.mode === 'unavailable' && (
        <section className="border-t border-line px-[var(--gutter)] pb-20 pt-10">
          <h2 className="title text-[clamp(28px,3.4vw,48px)]">Pinterest isn’t available here</h2>
          <p className="mt-4 max-w-[56ch] text-[17px] text-ink-2">{status.reason ?? 'This installation has no Pinterest connection.'} You can still read single images: drop one anywhere on this page.</p>
          {openSetup ? <button className="btn btn-solid btn-lg mt-8" onClick={openSetup}>Connect Pinterest</button> : <p className="mt-3 max-w-[56ch] text-[17px] text-ink-2">{RUNNER}</p>}
        </section>
      )}
      <AnimatePresence>
        {setup && <Setup key="setup" redirect={status?.redirect_uri ?? ''} pictures={pictures ?? []} id={appId} setId={setAppId} onClose={closeSetup} onSaved={accept} onClosedDown={() => void load(true)} />}
      </AnimatePresence>
      <AnimatePresence>
        {back === 'connected' && !reduced && !failed && <Welcome key="welcome" status={status} pictures={pictures} onDone={done} />}
      </AnimatePresence>
    </div>
  )
}
