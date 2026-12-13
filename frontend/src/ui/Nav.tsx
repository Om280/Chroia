import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { useStudio } from '@/state/studio'
import { Icon } from './Icon'

const LINKS = [['/mood', 'Mood'], ['/inspiration', 'Inspiration'], ['/studio', 'Studio'], ['/dna', 'DNA'], ['/library', 'Library']] as const

/** The mark is the current palette, in its real proportions. */
export function Mark({ className = 'h-5 w-7' }: { className?: string }) {
  const colors = useStudio((s) => s.colors)
  return (
    <span className={`flex overflow-hidden ${className}`} aria-hidden>
      {colors.map((c) => <span key={c.id} className="tint h-full" style={{ background: c.hex, flexGrow: c.weight, flexBasis: 0, transition: 'flex-grow 420ms var(--ease-out), background-color 420ms var(--ease-out)' }} />)}
    </span>
  )
}

export function Nav() {
  const { pathname } = useLocation()
  const home = pathname === '/'
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!home) return
    // On the home page the bar is transparent while it sits over the picture.
    const on = () => setScrolled(document.querySelector('[data-nav-solid]')!.getBoundingClientRect().top < 56)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [home])
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])
  const over = home && !scrolled && !open

  return (
    <header className={`fixed inset-x-0 top-0 z-50 transition-colors duration-200 ${over ? 'text-white' : 'border-b border-line bg-bg text-ink'}`}>
      <div className="flex h-[var(--nav-h)] items-center gap-1 md:gap-8 px-[var(--gutter)]">
        <NavLink to="/" className="flex items-center gap-2.5 text-[17px] font-[620] tracking-[-0.03em] [font-stretch:118%]" aria-label="CHROIA, home">
          <Mark /> Chroia
        </NavLink>
        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 md:flex">
          {LINKS.map(([to, label]) => (
            <NavLink key={to} to={to} className={({ isActive }) => `relative px-3 py-2 font-[540] transition-opacity after:absolute after:inset-x-3 after:bottom-1 after:h-[1.5px] after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-300 after:ease-out hover:after:scale-x-100 ${isActive ? 'after:scale-x-100' : over ? '' : 'text-ink-2 hover:text-ink'}`}>{label}</NavLink>
          ))}
        </nav>
        <SurroundToggle />
        <button className="btn btn-quiet btn-icon -mr-2 !text-current md:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} /></button>
      </div>
      {open && (
        <nav aria-label="Main" className="flex h-[calc(100dvh-var(--nav-h))] flex-col justify-end gap-1 bg-bg px-[var(--gutter)] pb-10 md:hidden">
          {LINKS.map(([to, label]) => (
            // Closes on click as well, because choosing the page you are on does not change the path.
            <NavLink key={to} to={to} onClick={() => setOpen(false)} className="group display py-2 text-[52px] text-ink-2 transition-colors duration-200 hover:text-ink focus-visible:text-ink active:text-ink aria-[current=page]:text-ink">
              <span className="inline-block transition-transform duration-300 ease-out group-hover:translate-x-3 group-focus-visible:translate-x-3 group-active:translate-x-3 group-aria-[current=page]:translate-x-0 motion-reduce:transform-none">
                {label}
                <Mark className="mt-1.5 h-[5px] origin-left scale-x-0 transition-transform duration-300 ease-out group-hover:scale-x-100 group-focus-visible:scale-x-100 group-active:scale-x-100 group-aria-[current=page]:scale-x-100 motion-reduce:transition-none" />
              </span>
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  )
}

function SurroundToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.surround === 'dark')
  useEffect(() => {
    document.documentElement.dataset.surround = dark ? 'dark' : 'light'
    try { localStorage.setItem('chroia.surround', dark ? 'dark' : 'light') } catch { /* private mode */ }
  }, [dark])
  return (
    <button className="btn btn-quiet btn-icon ml-auto !bg-transparent !text-current md:ml-0" onClick={() => setDark(!dark)} aria-label={dark ? 'Use a light surround' : 'Use a dark surround'} title={dark ? 'Light surround' : 'Dark surround'}>
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
  )
}
