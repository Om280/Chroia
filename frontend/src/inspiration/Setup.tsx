import { motion, useIsPresent, useReducedMotion } from 'framer-motion'
import { useEffect, useId, useRef, useState, type ClipboardEvent, type FormEvent, type ReactNode } from 'react'
import { ApiError, api } from '@/lib/api'
import { spring } from '@/lib/motion'
import type { PinterestStatus } from '@/lib/types'
import { Icon } from '@/ui/Icon'
import { problemOf, type Problem } from './errors'
import { bothKeys } from './keys'
import { leave } from './leave'
import { Parting } from './Wall'

const APPS = 'https://developers.pinterest.com/apps/'

const Step = ({ title, children }: { title: string; children: ReactNode }) => (
  <li className="grid gap-x-8 gap-y-2 border-t border-line py-5 lg:grid-cols-[190px_minmax(0,1fr)]">
    <h3 className="title text-[20px]">{title}</h3>
    <div className="grid min-w-0 justify-items-start gap-3.5 text-[15px] text-ink-2">{children}</div>
  </li>
)

function Address({ value }: { value: string }) {
  const code = useRef<HTMLElement>(null)
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (!said) return
    const t = setTimeout(() => setSaid(''), 4000)
    return () => clearTimeout(t)
  }, [said])
  const copy = () => navigator.clipboard.writeText(value).then(() => setSaid('Copied'), () => {
    getSelection()?.selectAllChildren(code.current!)
    setSaid('Selected')
  })
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <code ref={code} className="value min-w-0 select-all break-all bg-sunken px-3 py-2.5 text-ink">{value}</code>
      <button type="button" className="btn" onClick={() => void copy()}><Icon name={said === 'Copied' ? 'check' : 'copy'} /><span role="status">{said || 'Copy'}<span className="sr-only"> the redirect address</span></span></button>
      {said === 'Selected' && <p className="w-full text-[13px]">The browser blocked copying. The address is selected, so copy it by hand.</p>}
    </div>
  )
}

interface Props { redirect: string; pictures: string[]; id: string; setId: (id: string) => void; onClose: () => void; onSaved: (s: PinterestStatus) => void; onClosedDown: () => void }

/** The guided connection. It slides over the page as the wall of pictures, which parts to make room for the steps and shuts again on the way to Pinterest.
    Neither key is stored in the browser: the id lives as long as the page, the secret as long as this is open. */
export function Setup({ redirect, pictures, id, setId, onClose, onSaved, onClosedDown }: Props) {
  const here = useIsPresent()
  const reduced = useReducedMotion()
  const uid = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const idField = useRef<HTMLInputElement>(null)
  const secretField = useRef<HTMLInputElement>(null)
  const open = useRef(false)
  const sending = useRef(false)
  const [secret, setSecret] = useState('')
  const [shown, setShown] = useState(false)
  const [sorted, setSorted] = useState(false)
  const [stage, setStage] = useState<'idle' | 'checking' | 'leaving'>('idle')
  const [wrong, setWrong] = useState<{ id?: string; secret?: string; both?: boolean; form?: Problem }>({})

  // Closing hands focus and clicks back to the page at once, while the sheet is still travelling: opening again catches it mid-way.
  useEffect(() => {
    const d = dialog.current!
    open.current = here
    if (here && !d.open) { d.showModal(); heading.current!.focus() }
    if (!here) {
      if (d.open) d.close()
      setSecret('')
      setShown(false)
      setSorted(false)
      setWrong({})
    }
    return () => { open.current = false }
  }, [here])
  // The browser's back button can bring this page back exactly as it was left.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) { sending.current = false; setStage('idle'); onClose() } }
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [onClose])

  const take = (raw: string, set: (v: string) => void) => {
    const both = bothKeys(raw)
    if (both) { setId(both.id); setSecret(both.secret) } else set(raw.replace(/\s/g, ''))
    setSorted(!!both)
    setWrong({})
  }
  // A one-line field drops line breaks, so a paste of both values has to be read before it lands.
  const paste = (e: ClipboardEvent) => { const raw = e.clipboardData.getData('text'); if (bothKeys(raw)) { e.preventDefault(); take(raw, setId) } }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending.current) return
    if (!id || !secret) {
      setWrong({ ...(!id && { id: 'Paste the app id.' }), ...(!secret && { secret: 'Paste the app secret key.' }) })
      return (id ? secretField : idField).current!.focus()
    }
    sending.current = true
    setStage('checking')
    setWrong({})
    setSorted(false)
    setShown(false)
    setSecret('')
    try {
      const status = await api.pinterest.setup(id, secret)
      const go = open.current
      onSaved(status)
      if (!go) { sending.current = false; return setStage('idle') }
      setStage('leaving')
      leave.to(api.pinterest.connectUrl)
    } catch (err) {
      sending.current = false
      setStage('idle')
      if (!open.current) return
      const problem = problemOf(err)
      setWrong(err instanceof ApiError && err.code === 'pinterest_bad_app' ? { secret: `${problem.title}. ${problem.body}`, both: true }
        : { form: problem.action === 'retry' ? { ...problem, body: `${problem.body} CHROIA didn’t keep the secret key, so paste it again first.` } : problem })
      secretField.current!.focus()
      if (err instanceof ApiError && err.code === 'pinterest_setup_closed') onClosedDown()
    }
  }
  const busy = stage !== 'idle'
  const field = { autoComplete: 'off', autoCapitalize: 'off', spellCheck: false, readOnly: busy, onPaste: paste, 'aria-required': true } as const
  const away = reduced ? { opacity: 0 } : { y: '100%' }

  return (
    <dialog ref={dialog} aria-labelledby={`${uid}t`} onCancel={(e) => { e.preventDefault(); onClose() }} onClose={(e) => { if (here && !e.currentTarget.open) onClose() }}
      className={`fixed inset-0 z-[60] m-0 block size-full max-h-none max-w-none overflow-hidden bg-transparent p-0 text-ink backdrop:bg-transparent ${here ? '' : 'pointer-events-none'}`}>
      <motion.div className="absolute inset-0 bg-bg shadow-[0_60px_0_var(--bg)]" initial={away} animate={reduced ? { opacity: 1 } : { y: '0%' }} exit={away} transition={reduced ? { duration: 0.15 } : spring.glide}>
        <Parting urls={pictures} hung shut={stage === 'leaving'}>
          <div className="flex items-start justify-between gap-4">
            <h2 id={`${uid}t`} ref={heading} tabIndex={-1} className="display text-[clamp(38px,5vw,68px)] !outline-none">Connect Pinterest</h2>
            <button type="button" className="btn btn-quiet btn-icon -mr-2 shrink-0" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
          </div>
          <p className="mb-7 mt-4 max-w-[60ch] text-[16px] text-ink-2">Pinterest only opens boards to registered apps, so CHROIA needs the id and secret key of one. This is done once for this installation. After that, connecting takes one click and one approval on Pinterest.</p>
          <ol className="list-none" role="list">
            <Step title="Get an app from Pinterest">
              <p>Log in with a business account, or create one for free. In My apps, choose Connect app and fill in the request. The app’s name needs at least 3 Latin letters or digits and can’t contain the word “Pinterest”.</p>
              <p>Pinterest reviews the request and emails you the result. That can take time, so you can close this and come back. If you already have an app, carry on below.</p>
              <a className="btn" href={APPS} target="_blank" rel="noreferrer">Open My apps <Icon name="external" /><span className="sr-only">at Pinterest, in a new tab</span></a>
            </Step>
            <Step title="Give it this address">
              <p>On your app’s page, under Manage, open Configure. Paste this address into Redirect URIs exactly as it is, then choose Add.</p>
              <Address value={redirect} />
            </Step>
            <Step title="Paste its keys">
              <p>Your app’s page also shows its app id and app secret key. Paste them one at a time, or both at once into either field.</p>
              <form noValidate onSubmit={(e) => void submit(e)} className="grid w-full gap-x-3 gap-y-4 sm:grid-cols-[2fr_3fr]">
                <div className="min-w-0">
                  <label htmlFor={`${uid}i`} className="mb-1.5 block text-[14px] font-[550] text-ink">App id</label>
                  <input {...field} id={`${uid}i`} ref={idField} className="field !h-11 aria-invalid:shadow-[inset_0_0_0_1.5px_var(--ink)]" value={id} onChange={(e) => take(e.target.value, setId)} aria-invalid={!!wrong.id || !!wrong.both} aria-describedby={`${uid}ie${wrong.both ? ` ${uid}se` : ''}`} />
                  <p id={`${uid}ie`} role="alert" className="text-[14px] text-ink">{wrong.id && <span className="mt-2 block">{wrong.id}</span>}</p>
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${uid}s`} className="mb-1.5 block text-[14px] font-[550] text-ink">App secret key</label>
                  <div className="relative">
                    <input {...field} id={`${uid}s`} ref={secretField} type={shown ? 'text' : 'password'} className="field !h-11 !pr-[72px] aria-invalid:shadow-[inset_0_0_0_1.5px_var(--ink)]" value={secret} onChange={(e) => take(e.target.value, setSecret)} aria-invalid={!!wrong.secret} aria-describedby={`${uid}se`} />
                    <button type="button" className="btn btn-quiet absolute inset-y-0 right-0 !h-11" aria-label={shown ? 'Hide the secret key' : 'Show the secret key'} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
                  </div>
                  <p id={`${uid}se`} role="alert" className="text-[14px] text-ink">{wrong.secret && <span className="mt-2 block">{wrong.secret}</span>}</p>
                </div>
                <div className="sm:col-span-2">
                  <div role="alert" className="text-ink">{wrong.form && <p className="mb-4"><span className="font-[550]">{wrong.form.title}.</span> {wrong.form.body}</p>}</div>
                  <p role="status">{sorted && <span className="mb-4 block">Both values found. Each is in its own field.</span>}</p>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                    <button className="btn btn-solid btn-lg w-full sm:w-auto" disabled={busy}>{busy ? 'Checking with Pinterest' : wrong.form?.action === 'retry' ? 'Try again' : 'Connect Pinterest'}</button>
                    <p className="min-w-[220px] flex-1 text-[13px]">CHROIA asks for read-only access. The keys are kept encrypted on this installation and never shown again.</p>
                  </div>
                </div>
              </form>
            </Step>
          </ol>
        </Parting>
        {stage === 'leaving' && (
          <motion.p role="status" className="title absolute inset-x-0 top-1/2 z-20 mx-auto w-fit bg-bg px-7 py-5 text-[26px]" initial={reduced ? false : { y: 260 }} animate={{ y: '-50%' }} transition={spring.heavy}>Opening Pinterest</motion.p>
        )}
      </motion.div>
    </dialog>
  )
}
