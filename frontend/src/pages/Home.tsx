import { lazy, Suspense, useState } from 'react'
import { Footer } from '@/home/Footer'
import { Hero } from '@/home/Hero'
import { Sight } from '@/home/Sight'
import { Ways } from '@/home/Ways'
import { useInertialScroll } from '@/lib/motion'
import { works } from '@/home/works'

// The preview templates are the heaviest part of the page and sit two screens down.
const Applied = lazy(() => import('@/home/Applied').then((m) => ({ default: m.Applied })))

export function Home() {
  const [index, setIndex] = useState(0)
  useInertialScroll()
  const work = works[index]!
  return (
    <>
      <Hero work={work} index={index} onPick={setIndex} />
      <Ways work={work} />
      <Suspense fallback={<div className="h-[1200px]" />}><Applied work={work} index={index} onPick={setIndex} /></Suspense>
      <Sight work={work} />
      <Footer work={work} />
    </>
  )
}
