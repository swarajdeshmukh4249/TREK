import { motion, useScroll, useTransform } from 'framer-motion'
import { ArrowDown, ShieldCheck, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import Phone from './Phone'
import { ScreenLive } from './PhoneScreens'
import { PHOTOS } from '../../lib/photos'

const words = ['Every', 'trek,', 'watched', 'over.']

export default function Hero({ stats }) {
  const { scrollY } = useScroll()
  const photoY = useTransform(scrollY, [0, 800], [0, 160])
  const photoScale = useTransform(scrollY, [0, 800], [1.08, 1.2])
  const phoneY = useTransform(scrollY, [0, 600], [0, -90])
  const phoneRotate = useTransform(scrollY, [0, 600], [-4, 0])

  return (
    <section className="relative overflow-hidden bg-[#fbf4ea]">
      {/* full-bleed photo with an angled bottom edge */}
      <div className="relative h-[100svh] min-h-[680px] [clip-path:polygon(0_0,100%_0,100%_80%,0_100%)]">
        <motion.img src={PHOTOS.kedarkantha.src} alt="Trekkers on the snowy Kedarkantha trail"
          style={{ y: photoY, scale: photoScale }} className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/55 via-slate-950/25 to-slate-950/10" />
        <div className="relative z-10 mx-auto flex max-w-5xl flex-col items-center px-4 pt-28 text-center text-white sm:pt-32">
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
            className="mb-5 flex items-center gap-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
            <span className="flex items-center gap-1.5"><ShieldCheck size={14} /> Built for Indian trails</span>
            <span className="hidden h-3 w-px bg-white/40 sm:block" />
            <span className="hidden sm:block">PostgreSQL + MongoDB</span>
          </motion.div>
          <h1 className="text-[clamp(2.6rem,7vw,5.2rem)] font-extrabold leading-[1.02]">
            {words.map((w, i) => (
              <motion.span key={w} className="mr-[0.22em] inline-block"
                initial={{ opacity: 0, y: 40, rotate: 4 }} animate={{ opacity: 1, y: 0, rotate: 0 }}
                transition={{ delay: 0.15 + i * 0.09, type: 'spring', stiffness: 120, damping: 16 }}>{w}</motion.span>
            ))}
          </h1>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 }}
            className="mt-5 max-w-xl text-base text-white/85 sm:text-lg">
            Live tracking, checkpoint check-ins and an early-warning risk engine that sends the nearest rescue team in minutes.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}
            className="mt-7 flex flex-wrap items-center justify-center gap-4">
            <Link to="/treks" className="group flex items-center gap-2 rounded-full bg-white py-2 pl-2 pr-5 text-sm font-bold text-slate-900 shadow-lg transition hover:-translate-y-0.5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-sunrise-500 text-white transition group-hover:rotate-12"><ShieldCheck size={16} /></span>
              Find a safe trek
            </Link>
            <div className="text-left text-xs text-white/85">
              <div className="flex text-amber-300">{[...Array(5)].map((_, i) => <Star key={i} size={13} fill="currentColor" />)}</div>
              <span className="font-semibold">{stats?.completed_trips?.toLocaleString('en-IN') ?? '1,600+'} safe trips tracked</span>
            </div>
          </motion.div>
        </div>
      </div>

      {/* the phone rising out of the photo */}
      <div className="pointer-events-none relative z-20 -mt-[200px] flex justify-center pb-16 sm:-mt-[230px]">
        <motion.div initial={{ y: 160, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.4, type: 'spring', stiffness: 60, damping: 16 }} style={{ y: phoneY }}>
          <Phone style={{ rotate: phoneRotate }} className="pointer-events-auto">
            <ScreenLive />
          </Phone>
        </motion.div>
        <FloatingCard className="left-[calc(50%-330px)] top-24" delay={1.1} rotate={-6}>
          <p className="text-[11px] font-semibold text-slate-500">Checked in</p>
          <p className="text-sm font-bold">✅ First Iron Ladder</p>
        </FloatingCard>
        <FloatingCard className="left-[calc(50%+170px)] top-56" delay={1.3} rotate={5}>
          <p className="text-[11px] font-semibold text-slate-500">Live vitals</p>
          <p className="text-sm font-bold">SpO2 96% · ♥ 112</p>
        </FloatingCard>
        <motion.a href="#story" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 }}
          className="font-marker pointer-events-auto absolute bottom-2 flex items-center gap-1.5 text-lg text-slate-700">
          <ArrowDown size={16} className="animate-bounce" /> see how it works
        </motion.a>
      </div>
    </section>
  )
}

function FloatingCard({ children, className, delay, rotate }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.6, rotate: 0 }} animate={{ opacity: 1, scale: 1, rotate }}
      transition={{ delay, type: 'spring', stiffness: 180, damping: 14 }}
      className={`absolute z-30 hidden rounded-2xl bg-white/95 px-4 py-3 shadow-[var(--shadow-lift)] backdrop-blur md:block ${className}`}>
      <motion.div animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut' }}>{children}</motion.div>
    </motion.div>
  )
}
