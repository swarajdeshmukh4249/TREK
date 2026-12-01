import { useRef } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'
import { Link } from 'react-router-dom'
import { TREK_PHOTO } from '../../lib/photos'

const SHORT = { kalsubai: 'KALSUBAI', harishchandragad: 'HARISHCHANDRAGAD', rajmachi: 'RAJMACHI', torna: 'TORNA',
  kedarkantha: 'KEDARKANTHA', triund: 'TRIUND', 'hampta-pass': 'HAMPTA' }
const TAGLINE = {
  kalsubai: 'The roof of Maharashtra, one ladder at a time.',
  harishchandragad: 'Cave temples, Taramati and the edge of Konkan Kada.',
  rajmachi: 'A long, gentle walk to twin forts. The perfect first trek.',
  torna: 'Steep rock, big history, the first fort of Swarajya.',
  kedarkantha: 'Snow, pine forests and a pre-dawn summit above 3,800 m.',
  triund: 'A short, steep climb to face the Dhauladhar wall.',
  'hampta-pass': 'From green Kullu to desert Lahaul over a 4,270 m pass.',
}

/** Rivian-style pinned horizontal showcase: giant name behind, photo in front. */
export default function TrekShowcase({ treks }) {
  const ref = useRef(null)
  const n = treks.length || 1
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const x = useTransform(scrollYProgress, [0, 1], ['0vw', `-${(n - 1) * 100}vw`])
  const bar = useTransform(scrollYProgress, [0, 1], ['0%', '100%'])

  return (
    <section ref={ref} style={{ height: `${n * 85 + 15}vh` }} className="relative bg-[#f2f2f0]">
      <div className="sticky top-0 h-screen overflow-hidden">
        <div className="absolute inset-x-0 top-[88px] z-20 mx-auto flex max-w-6xl items-end justify-between px-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Trails we watch over</p>
            <h2 className="mt-0.5 text-lg font-extrabold sm:text-xl">Seven treks. One safety net.</h2>
          </div>
          <div className="hidden h-1 w-40 overflow-hidden rounded-full bg-slate-300 sm:block">
            <motion.div className="h-full bg-slate-900" style={{ width: bar }} />
          </div>
        </div>
        <motion.div style={{ x }} className="flex h-full">
          {treks.map((t, i) => <Slide key={t.slug} trek={t} index={i} progress={scrollYProgress} n={n} />)}
        </motion.div>
      </div>
    </section>
  )
}

function Slide({ trek, index, progress, n }) {
  const center = n === 1 ? 0 : index / (n - 1)
  const range = [center - 1 / n, center, center + 1 / n]
  const wordX = useTransform(progress, range, ['30%', '0%', '-30%'])
  const photoScale = useTransform(progress, range, [0.82, 1, 0.82])
  const photoRotate = useTransform(progress, range, [3, 0, -3])
  const photo = TREK_PHOTO[trek.slug]
  const word = SHORT[trek.slug] ?? trek.name.toUpperCase()
  const size = `min(16vw, ${Math.round(140 / word.length)}vw, 24vh)`

  return (
    <div className="flex h-full w-screen shrink-0 flex-col items-center justify-center px-6 pt-28">
      <motion.h3 style={{ x: wordX, fontSize: size }}
        className="pointer-events-none select-none whitespace-nowrap font-extrabold leading-[0.8] tracking-[-0.05em] text-slate-950">
        {word}
      </motion.h3>
      {/* the photo overlaps the lower half of the giant word, like a car parked in front of it */}
      <motion.div style={{ scale: photoScale, rotate: photoRotate, marginTop: `calc(${size} * -0.42)` }}
        className="relative z-10 aspect-[2/1] h-[40vh] max-w-[86vw] overflow-hidden rounded-[28px] shadow-[0_40px_70px_-28px_rgb(15_23_42/0.55)]">
        {photo && <img src={photo.src} alt={photo.caption} className="h-full w-full object-cover" />}
        <div className="absolute left-4 top-4 flex gap-2">
          <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold capitalize text-slate-900 backdrop-blur">{trek.difficulty}</span>
          <span className="rounded-full bg-slate-900/80 px-3 py-1 text-xs font-bold text-white backdrop-blur">Safety grade {trek.safety_grade}</span>
        </div>
      </motion.div>
      <div className="relative z-10 mt-6 text-center">
        <p className="text-lg font-semibold sm:text-xl">{TAGLINE[trek.slug] ?? trek.description}</p>
        <p className="mt-1 text-sm text-slate-600">
          {trek.max_altitude_m.toLocaleString('en-IN')} m · {trek.distance_km} km · {trek.duration_days} {trek.duration_days > 1 ? 'days' : 'day'} · {trek.region}
          {trek.next_price_inr ? ` · from ₹${Number(trek.next_price_inr).toLocaleString('en-IN')}` : ''}
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <Link to={`/treks/${trek.slug}`} className="rounded-full bg-slate-950 px-7 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-black">Explore</Link>
          <Link to={`/treks/${trek.slug}#batches`} className="rounded-full bg-white px-7 py-3 text-sm font-semibold text-slate-900 shadow-sm transition hover:-translate-y-0.5">Book a batch</Link>
        </div>
      </div>
    </div>
  )
}
