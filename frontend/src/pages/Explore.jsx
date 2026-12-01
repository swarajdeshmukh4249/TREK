import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Clock, Mountain, Route, Search, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DifficultyBadge, GradeBadge } from '../components/badges'
import { ErrorNote, Loading, Page } from '../components/ui'
import { useApi } from '../lib/hooks'
import { fmtINR, fmtShortDate } from '../lib/format'
import { TREK_PHOTO } from '../lib/photos'

const FILTERS = ['all', 'easy', 'moderate', 'difficult']
const SORTS = { altitude: 'Altitude', safety: 'Safest first', soonest: 'Next batch' }

export default function Explore() {
  const { data: treks, loading, error } = useApi('/treks')
  const [q, setQ] = useState('')
  const [diff, setDiff] = useState('all')
  const [sort, setSort] = useState('altitude')

  const shown = useMemo(() => {
    const list = (treks ?? []).filter((t) =>
      (diff === 'all' || t.difficulty === diff) &&
      (!q || `${t.name} ${t.region} ${t.state}`.toLowerCase().includes(q.toLowerCase())))
    const by = {
      altitude: (a, b) => a.max_altitude_m - b.max_altitude_m,
      safety: (a, b) => (a.incidents_per_100 ?? 99) - (b.incidents_per_100 ?? 99),
      soonest: (a, b) => new Date(a.next_start_time ?? 8.64e15) - new Date(b.next_start_time ?? 8.64e15),
    }
    return [...list].sort(by[sort])
  }, [treks, q, diff, sort])

  return (
    <Page>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <p className="font-marker text-xl text-sunrise-600">explore</p>
        <h1 className="text-4xl font-extrabold sm:text-5xl">Find your next trail</h1>
        <p className="mt-2 max-w-xl text-slate-500">Every trek shows a live safety grade from real incidents per 100 trekkers, plus the next batch with seats left.</p>
      </motion.div>

      <div className="sticky top-20 z-30 mt-8 flex flex-col gap-3 rounded-2xl border border-line bg-white/85 p-3 shadow-[var(--shadow-soft)] backdrop-blur-xl sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" placeholder="Search by name or region…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {FILTERS.map((f) => (
            <button key={f} onClick={() => setDiff(f)} className="relative rounded-lg px-3 py-1.5 text-sm font-semibold capitalize">
              {diff === f && <motion.span layoutId="diff-pill" className="absolute inset-0 rounded-lg bg-white shadow-sm" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
              <span className={`relative ${diff === f ? 'text-slate-900' : 'text-slate-500'}`}>{f}</span>
            </button>
          ))}
        </div>
        <select className="input sm:w-44" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <ErrorNote error={error} />
      {loading ? <Loading label="Loading treks" /> : (
        <motion.div layout className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {shown.map((t, i) => <TrekCard key={t.slug} trek={t} index={i} />)}
          </AnimatePresence>
          {!shown.length && <p className="col-span-full py-16 text-center text-slate-500">No treks match. Try another filter.</p>}
        </motion.div>
      )}
    </Page>
  )
}

function TrekCard({ trek, index }) {
  const photo = TREK_PHOTO[trek.slug]
  return (
    <motion.div layout initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
      transition={{ delay: index * 0.05, type: 'spring', stiffness: 160, damping: 20 }} whileHover={{ y: -6 }}>
      <Link to={`/treks/${trek.slug}`} className="group block overflow-hidden rounded-3xl border border-line bg-white shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]">
        <div className="relative aspect-[4/3] overflow-hidden">
          {photo && <img src={photo.src} alt={photo.caption} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-110" />}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
          <div className="absolute left-3 top-3 flex gap-1.5"><DifficultyBadge value={trek.difficulty} /><GradeBadge grade={trek.safety_grade} /></div>
          <div className="absolute bottom-3 left-4 right-4 text-white">
            <p className="text-xs font-semibold opacity-80">{trek.region}, {trek.state}</p>
            <h3 className="text-xl font-extrabold">{trek.name}</h3>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-line border-b border-line text-center text-xs">
          <Stat icon={Mountain} value={`${trek.max_altitude_m.toLocaleString('en-IN')} m`} />
          <Stat icon={Route} value={`${trek.distance_km} km`} />
          <Stat icon={Clock} value={`${trek.duration_days} ${trek.duration_days > 1 ? 'days' : 'day'}`} />
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-sm">
          {trek.next_batch_id ? (
            <>
              <span className="text-slate-500">Next: <b className="text-slate-900">{fmtShortDate(trek.next_start_time)}</b> · <Users size={12} className="inline" /> {trek.next_seats_left} left</span>
              <span className="font-bold text-brand-700">{fmtINR(trek.next_price_inr)}</span>
            </>
          ) : <span className="text-slate-400">No upcoming batches</span>}
        </div>
      </Link>
    </motion.div>
  )
}

const Stat = ({ icon: Icon, value }) => (
  <div className="flex items-center justify-center gap-1.5 py-2.5 font-semibold text-slate-700"><Icon size={13} className="text-slate-400" />{value}</div>
)
