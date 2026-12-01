import { useRef, useState } from 'react'
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion'
import Phone from './Phone'
import { ScreenAlert, ScreenCheckin, ScreenLive, ScreenPick, ScreenProfile, ScreenRescue } from './PhoneScreens'

const CHAPTERS = [
  { id: 'plan', label: 'Plan', bg: '#fbf4ea', accent: '#ea580c' },
  { id: 'track', label: 'Track', bg: '#e8f6ef', accent: '#047857' },
  { id: 'rescue', label: 'Rescue', bg: '#fdeeee', accent: '#e11d48' },
]

const STEPS = [
  { chapter: 0, eyebrow: 'Trail finder', title: ['Pick a trek', 'that fits you'], body: 'Every trail shows a live safety grade, worked out from real incidents per 100 trekkers. No guesswork.',
    screen: ScreenPick, statusDark: true, side: 'left', card: { text: '🛡️ Safety grade A', sub: '1.4 incidents / 100 trekkers', pos: '-right-24 top-40', rot: 6 } },
  { chapter: 0, eyebrow: 'Safety profile', title: ['Your medical card,', 'always with the team'], body: 'Blood group, conditions and emergency contacts. You can\'t book until it\'s filled in, because rescuers need it most when you can\'t speak.',
    screen: ScreenProfile, side: 'left', card: { text: '🎟️ Seat booked', sub: 'Kedarkantha · 4 Dec · 8 seats left', pos: '-left-28 bottom-28', rot: -7 } },
  { chapter: 1, eyebrow: 'Live tracking', title: ['Everyone on the map,', 'every few seconds'], body: 'GPS and wearable vitals stream in live. Your guide and the control room see the whole group, not just a WhatsApp ping.',
    screen: ScreenLive, side: 'right', card: { text: '📡 36 trekkers live', sub: 'Kalsubai · Triund · Kedarkantha · Hampta', pos: '-left-32 top-32', rot: -5 } },
  { chapter: 1, eyebrow: 'Checkpoint check-ins', title: ['Check in at', 'every checkpoint'], body: 'Tap, or let the geofence do it. Each check-in is compared with the planned schedule, so delays show up early.',
    screen: ScreenCheckin, side: 'right', card: { text: '🏔️ Summit reached!', sub: 'Kalsubai · 1,646 m · 07:52', pos: '-right-28 top-24', rot: 7 } },
  { chapter: 2, eyebrow: 'Early warning', title: ['We notice', 'before you call'], body: 'The risk engine scores every trekker every 10 seconds: overdue, off route, low oxygen, storm zones, lost signal.',
    screen: ScreenAlert, statusDark: true, side: 'left', card: { text: '🚨 Alert sent', sub: 'Control room + guide notified', pos: '-right-28 top-44', rot: 6 } },
  { chapter: 2, eyebrow: 'Rescue dispatch', title: ['The nearest team,', 'already moving'], body: 'One click finds the closest available rescue team with a geo query and sends them with the trekker\'s medical card.',
    screen: ScreenRescue, side: 'left', card: { text: '✚ Team dispatched', sub: 'Avg dispatch time 8.6 min', pos: '-left-28 bottom-36', rot: -6 } },
]

export default function PhoneStory() {
  const ref = useRef(null)
  const [step, setStep] = useState(0)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  useMotionValueEvent(scrollYProgress, 'change', (v) => setStep(Math.min(STEPS.length - 1, Math.floor(v * STEPS.length))))
  const wobble = useTransform(scrollYProgress, [0, 1], [-8, 8])

  const s = STEPS[step]
  const chapter = CHAPTERS[s.chapter]
  const phoneLeft = s.side === 'left'
  const Screen = s.screen

  const jumpTo = (chapterIdx) => {
    const target = STEPS.findIndex((x) => x.chapter === chapterIdx)
    const el = ref.current
    if (!el) return
    const top = el.offsetTop + (target / STEPS.length) * (el.offsetHeight - window.innerHeight) + 4
    window.scrollTo({ top, behavior: 'smooth' })
  }

  return (
    <section id="story" ref={ref} style={{ height: `${STEPS.length * 95 + 100}vh` }} className="relative">
      <motion.div className="sticky top-0 flex h-screen items-center overflow-hidden"
        animate={{ backgroundColor: chapter.bg }} transition={{ duration: 0.6 }}>
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-6 md:grid-cols-2">
          {/* phone */}
          <motion.div className={`relative flex justify-center ${phoneLeft ? 'md:order-1' : 'md:order-2'}`}
            layout transition={{ type: 'spring', stiffness: 70, damping: 18 }} style={{ perspective: 1400 }}>
            <Phone statusDark={s.statusDark} className="scale-[0.78] sm:scale-90 md:scale-100"
              animate={{ rotateY: phoneLeft ? 14 : -14, rotateX: 4, rotateZ: phoneLeft ? -3 : 3 }}
              style={{ y: wobble }} transition={{ type: 'spring', stiffness: 60, damping: 14 }}
              overlay={(
              <AnimatePresence mode="wait">
                <motion.div key={`card-${step}`}
                  className={`absolute z-50 hidden w-56 rounded-2xl bg-white p-3.5 shadow-[0_24px_50px_-12px_rgb(15_23_42/0.35)] sm:block ${s.card.pos}`}
                  initial={{ opacity: 0, scale: 0.5, rotate: 0, y: 30, z: 90 }} animate={{ opacity: 1, scale: 1, rotate: s.card.rot, y: 0, z: 90 }}
                  exit={{ opacity: 0, scale: 0.7, y: -20 }} transition={{ type: 'spring', stiffness: 220, damping: 15, delay: 0.25 }}>
                  <p className="text-sm font-bold">{s.card.text}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{s.card.sub}</p>
                </motion.div>
              </AnimatePresence>
              )}>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div key={step} className="absolute inset-0"
                  initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.45 }}>
                  <Screen />
                </motion.div>
              </AnimatePresence>
            </Phone>
          </motion.div>

          {/* text */}
          <div className={`relative min-h-[220px] ${phoneLeft ? 'md:order-2' : 'md:order-1 md:text-right'}`}>
            <AnimatePresence mode="wait">
              <motion.div key={step} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -24 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                <p className="font-marker text-xl" style={{ color: chapter.accent }}>{s.eyebrow}</p>
                <h2 className="mt-2 text-[clamp(2rem,4.2vw,3.4rem)] font-extrabold leading-[1.05] text-slate-900">
                  {s.title[0]}<br />{s.title[1]}
                </h2>
                <p className={`mt-4 max-w-md text-base text-slate-600 ${phoneLeft ? '' : 'md:ml-auto'}`}>{s.body}</p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* chapter tabs */}
        <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-6">
          {CHAPTERS.map((c, i) => {
            const active = i === s.chapter
            return (
              <button key={c.id} onClick={() => jumpTo(i)} className="font-marker relative px-3 py-1 text-xl uppercase tracking-wide">
                {active && (
                  <motion.span layoutId="chapter-pill" className="absolute inset-0 -rotate-3 rounded-lg"
                    style={{ backgroundColor: c.accent }} transition={{ type: 'spring', stiffness: 300, damping: 26 }} />
                )}
                <span className={`relative ${active ? 'text-white' : 'text-slate-500 hover:text-slate-800'}`}>{c.label}</span>
              </button>
            )
          })}
        </div>
        {/* step dots */}
        <div className="absolute right-6 top-1/2 hidden -translate-y-1/2 flex-col gap-2 md:flex">
          {STEPS.map((_, i) => (
            <motion.span key={i} className="block w-1.5 rounded-full" animate={{ height: i === step ? 22 : 6, backgroundColor: i === step ? chapter.accent : '#cbd5e1' }} />
          ))}
        </div>
      </motion.div>
    </section>
  )
}
