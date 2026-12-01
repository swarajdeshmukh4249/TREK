import { motion } from 'framer-motion'
import { ArrowUpRight, Backpack, Compass, Radar, Siren } from 'lucide-react'
import { Link } from 'react-router-dom'

const ROLES = [
  { icon: Backpack, title: 'Trekkers', body: 'Book safely, check in, track your vitals and press SOS when it matters.', to: '/register', tint: 'from-sunrise-100 to-white', iconBg: 'bg-sunrise-500' },
  { icon: Compass, title: 'Guides', body: 'Your whole group on one screen, with medical flags and one-tap check-ins.', to: '/login', tint: 'from-brand-100 to-white', iconBg: 'bg-brand-600' },
  { icon: Siren, title: 'Rescue teams', body: 'Missions with exact location, medical card and a live trail of where they went.', to: '/login', tint: 'from-sky-100 to-white', iconBg: 'bg-blue-600' },
  { icon: Radar, title: 'Control room', body: 'A live map of every trail, real-time alerts and one-click dispatch.', to: '/login', tint: 'from-rose-100 to-white', iconBg: 'bg-rose-600' },
]

export default function Roles() {
  return (
    <section className="bg-white py-24">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="max-w-2xl">
          <p className="font-marker text-xl text-brand-600">one platform, four views</p>
          <h2 className="mt-2 text-4xl font-extrabold sm:text-5xl">Everyone on the mountain, on the same page.</h2>
        </motion.div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ROLES.map((r, i) => (
            <motion.div key={r.title} initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
              transition={{ delay: i * 0.08, type: 'spring', stiffness: 120, damping: 18 }} whileHover={{ y: -8, rotate: i % 2 ? 1 : -1 }}>
              <Link to={r.to} className={`group block h-full rounded-3xl border border-line bg-gradient-to-b ${r.tint} p-6 shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]`}>
                <div className={`grid h-12 w-12 place-items-center rounded-2xl ${r.iconBg} text-white shadow-lg transition group-hover:scale-110 group-hover:-rotate-6`}><r.icon size={22} /></div>
                <h3 className="mt-6 flex items-center justify-between text-xl font-bold">{r.title}<ArrowUpRight size={18} className="text-slate-400 transition group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:text-slate-900" /></h3>
                <p className="mt-2 text-sm text-slate-600">{r.body}</p>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
