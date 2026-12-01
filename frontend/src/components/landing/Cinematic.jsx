import { useRef } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'
import Counter from '../Counter'
import { PHOTOS } from '../../lib/photos'

/** Rivian-style full-bleed photo with a zoom-out parallax and a spec strip. */
export default function Cinematic({ stats }) {
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const scale = useTransform(scrollYProgress, [0, 0.6], [1.25, 1])
  const y = useTransform(scrollYProgress, [0, 1], ['-6%', '6%'])
  const textY = useTransform(scrollYProgress, [0.1, 0.5], [80, 0])
  const textOpacity = useTransform(scrollYProgress, [0.15, 0.45], [0, 1])

  const specs = [
    { value: stats?.on_trail_now, label: 'Trekkers on the trail right now', live: true },
    { value: stats?.avg_dispatch_minutes, decimals: 1, suffix: ' min', label: 'Average time to dispatch a rescue team' },
    { value: stats?.completed_trips, label: 'Trips tracked from start to finish' },
    { value: stats?.rescue_teams, label: 'Rescue teams on the network' },
  ]
  return (
    <section ref={ref} className="bg-[#f2f2f0]">
      <div className="relative h-[110vh] overflow-hidden">
        <motion.img src={PHOTOS.snowPeaks.src} alt={PHOTOS.snowPeaks.caption} style={{ scale, y }}
          className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-slate-950/0" />
        <motion.div style={{ y: textY, opacity: textOpacity }} className="absolute bottom-[12%] left-0 right-0 mx-auto max-w-6xl px-6 text-white">
          <h2 className="max-w-3xl text-[clamp(2.4rem,6vw,5rem)] font-extrabold leading-[1.02] [text-shadow:0_4px_30px_rgb(0_0_0/0.45)]">Built for the Sahyadris.<br />Ready for the Himalayas.</h2>
          <p className="mt-4 max-w-xl text-white/80">From monsoon ladders on Kalsubai to snow above 3,800 m on Kedarkantha, the same safety net follows every trekker.</p>
        </motion.div>
      </div>
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-y-10 px-6 py-16 md:grid-cols-4">
        {specs.map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
            transition={{ delay: i * 0.1, duration: 0.6 }} className={`px-4 ${i ? 'md:border-l md:border-slate-300' : ''}`}>
            <p className="flex items-center gap-2 text-4xl font-extrabold tracking-tight sm:text-5xl">
              <Counter value={s.value} decimals={s.decimals} suffix={s.suffix} />
              {s.live && <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" /></span>}
            </p>
            <p className="mt-2 text-sm text-slate-600">{s.label}</p>
          </motion.div>
        ))}
      </div>
    </section>
  )
}
