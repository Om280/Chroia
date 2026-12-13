import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import { DropAnywhere } from './ui/DropAnywhere'
import { Nav } from './ui/Nav'
import { Sweep } from './ui/Sweep'
import { Toasts } from './ui/toast'
import { Home } from './pages/Home'

const Studio = lazy(() => import('./pages/Studio'))
const Mood = lazy(() => import('./pages/Mood'))
const Inspiration = lazy(() => import('./pages/Inspiration'))
const Library = lazy(() => import('./pages/Library'))
const Dna = lazy(() => import('./pages/Dna'))

const TITLES: Record<string, string> = { '/': 'CHROIA: Colour, Composed.', '/studio': 'Studio | CHROIA', '/mood': 'Mood | CHROIA', '/inspiration': 'Inspiration | CHROIA', '/library': 'Library | CHROIA', '/dna': 'Palette DNA | CHROIA' }

export function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = TITLES[pathname] ?? TITLES['/']!
  }, [pathname])
  return (
    <>
      <a href="#main" className="btn btn-solid fixed left-3 top-3 z-[100] -translate-y-20 focus:translate-y-0">Skip to content</a>
      <Nav />
      <main id="main" tabIndex={-1} className="outline-none">
        <Suspense fallback={<div className="h-dvh" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/studio" element={<Studio />} />
            <Route path="/mood" element={<Mood />} />
            <Route path="/inspiration" element={<Inspiration />} />
            <Route path="/library" element={<Library />} />
            <Route path="/dna" element={<Dna />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Sweep />
      <DropAnywhere />
      <Toasts />
    </>
  )
}

function NotFound() {
  return (
    <div className="flex h-dvh flex-col items-start justify-end gap-6 px-[var(--gutter)] pb-16">
      <h1 className="display text-[clamp(44px,8vw,120px)]">No page here.</h1>
      <a className="btn btn-solid btn-lg" href="/">Go to the start</a>
    </div>
  )
}
