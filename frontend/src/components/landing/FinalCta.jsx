import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { PHOTOS } from '../../lib/photos'

export default function FinalCta() {
  return (
    <section className="bg-white px-4 pb-24">
      <motion.div initial={{ opacity: 0, scale: 0.94 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }}
        transition={{ type: 'spring', stiffness: 80, damping: 18 }}
        className="relative mx-auto max-w-6xl overflow-hidden rounded-[36px]">
        <img src={PHOTOS.triund.src} alt={PHOTOS.triund.caption} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-950/40 to-transparent" />
        <div className="relative px-8 py-20 text-white sm:px-14 sm:py-28">
          <p className="font-marker text-2xl text-sunrise-300">your next summit is waiting</p>
          <h2 className="mt-2 max-w-xl text-4xl font-extrabold sm:text-6xl">Go further. We've got your back.</h2>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register" className="rounded-full bg-white px-7 py-3.5 text-sm font-bold text-slate-900 transition hover:-translate-y-0.5">Create free account</Link>
            <Link to="/treks" className="rounded-full border border-white/50 px-7 py-3.5 text-sm font-bold text-white backdrop-blur transition hover:bg-white/10">Browse treks</Link>
          </div>
        </div>
      </motion.div>
    </section>
  )
}
