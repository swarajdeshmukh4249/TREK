import { useRef, useState } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'
import { AlertTriangle, ArrowLeft, CalendarDays, Clock, Mountain, Route, ShieldCheck, Star, ThumbsUp, Users } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Marker, Polyline, Tooltip } from 'react-leaflet'
import { DifficultyBadge, GradeBadge } from '../components/badges'
import ElevationChart from '../components/ElevationChart'
import { BaseMap, checkpointIcon, FitBounds } from '../components/maps'
import { useToast } from '../components/Toast'
import { ErrorNote, Loading, Reveal, Spinner } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { durationLabel, fmtDate, fmtINR, fmtTime, timeAgo, titleCase } from '../lib/format'
import { useApi } from '../lib/hooks'
import { TREK_PHOTO } from '../lib/photos'

export default function TrekDetail() {
  const { slug } = useParams()
  const { data, loading, error, reload } = useApi(`/treks/${slug}`)
  const heroRef = useRef(null)
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const imgY = useTransform(scrollYProgress, [0, 1], ['0%', '18%'])
  const titleY = useTransform(scrollYProgress, [0, 1], [0, -40])

  if (loading) return <div className="pt-28"><Loading label="Loading trek" /></div>
  if (error) return <div className="mx-auto max-w-3xl px-4 pt-28"><ErrorNote error={error} /></div>
  const { trek, checkpoints, batches, safety, reports } = data
  const photo = TREK_PHOTO[trek.slug]
  const route = checkpoints.map((c) => [c.lat, c.lng])

  return (
    <motion.main initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <section ref={heroRef} className="relative h-[72vh] min-h-[480px] overflow-hidden">
        {photo && <motion.img src={photo.src} alt={photo.caption} style={{ y: imgY }} className="absolute inset-x-0 -top-[12%] h-[130%] w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-slate-950/30" />
        <motion.div style={{ y: titleY }} className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-6 pb-20 text-white">
          <Link to="/treks" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-white/80 hover:text-white"><ArrowLeft size={16} /> All treks</Link>
          <div className="flex flex-wrap gap-2"><DifficultyBadge value={trek.difficulty} /><GradeBadge grade={trek.safety_grade} /></div>
          <motion.h1 initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 90 }}
            className="mt-3 text-[clamp(2.4rem,6vw,4.5rem)] font-extrabold leading-none">{trek.name}</motion.h1>
          <p className="mt-2 text-white/80">{trek.region}, {trek.state} · Best season {trek.best_season}</p>
        </motion.div>
      </section>

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="relative z-10 -mt-8 grid grid-cols-2 gap-3 rounded-3xl border border-line bg-white p-4 shadow-[var(--shadow-lift)] sm:grid-cols-4">
          {[[Mountain, `${trek.max_altitude_m.toLocaleString('en-IN')} m`, 'Max altitude'], [Route, `${trek.distance_km} km`, 'Distance'],
            [Clock, `${trek.duration_days} ${trek.duration_days > 1 ? 'days' : 'day'}`, 'Duration'], [Users, (trek.total_trekkers ?? 0).toLocaleString('en-IN'), 'Trekkers tracked']].map(([Icon, v, k], i) => (
            <motion.div key={k} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06 }} className="flex items-center gap-3 p-2">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon size={18} /></div>
              <div><p className="text-lg font-bold leading-tight">{v}</p><p className="text-xs text-slate-500">{k}</p></div>
            </motion.div>
          ))}
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_360px]">
          <div className="space-y-8">
            <Reveal><p className="text-lg leading-relaxed text-slate-700">{trek.description}</p></Reveal>

            <Reveal className="card overflow-hidden">
              <div className="h-[380px]">
                <BaseMap scrollWheelZoom={false}>
                  <FitBounds points={route} fitKey={trek.slug} padding={50} />
                  <Polyline positions={route} pathOptions={{ color: '#059669', weight: 4, dashArray: '2 9', lineCap: 'round', className: 'route-march' }} />
                  {checkpoints.map((c) => (
                    <Marker key={c.checkpoint_id} position={[c.lat, c.lng]} icon={checkpointIcon(c.seq_no, { summit: c.is_summit })}>
                      <Tooltip direction="top" offset={[0, -10]}>{c.name} · {c.altitude_m} m</Tooltip>
                    </Marker>
                  ))}
                </BaseMap>
              </div>
              <div className="border-t border-line p-4">
                <p className="mb-2 text-sm font-bold">Elevation profile</p>
                <ElevationChart checkpoints={checkpoints} />
              </div>
            </Reveal>

            <Reveal>
              <h2 className="text-2xl font-extrabold">Checkpoint schedule</h2>
              <p className="text-sm text-slate-500">Expected time from the start. Missing a checkpoint by more than 30 minutes raises an alert automatically.</p>
              <ol className="mt-5">
                {checkpoints.map((c, i) => (
                  <motion.li key={c.checkpoint_id} initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }}
                    transition={{ delay: i * 0.06 }} className="relative flex gap-4 pb-6 last:pb-0">
                    {i < checkpoints.length - 1 && <span className="absolute left-[15px] top-8 h-full w-0.5 bg-brand-100" />}
                    <span className={`z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${c.is_summit ? 'bg-sunrise-500 text-white' : 'bg-brand-600 text-white'}`}>{c.is_summit ? '▲' : c.seq_no}</span>
                    <div className="flex flex-1 flex-wrap items-baseline justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-3">
                      <div><p className="font-semibold">{c.name}</p><p className="text-xs text-slate-500">{c.altitude_m.toLocaleString('en-IN')} m{c.altitude_gain_m ? ` · ${c.altitude_gain_m > 0 ? '+' : ''}${c.altitude_gain_m} m` : ''}</p></div>
                      <span className="chip bg-slate-100 text-slate-600">{i === 0 ? 'Start' : `+${durationLabel(c.cumulative_minutes)}`}</span>
                    </div>
                  </motion.li>
                ))}
              </ol>
            </Reveal>

            <Reports trekId={trek.trek_id} checkpoints={checkpoints} initial={reports} />
          </div>

          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <Batches batches={batches} onBooked={reload} />
            {safety && (
              <Reveal className="card p-5">
                <p className="flex items-center gap-2 font-bold"><ShieldCheck size={18} className="text-brand-600" /> Safety record</p>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-slate-50 p-3"><p className="text-2xl font-extrabold">{safety.incidents_per_100 ?? '—'}</p><p className="text-xs text-slate-500">incidents / 100 trekkers</p></div>
                  <div className="rounded-xl bg-slate-50 p-3"><p className="text-2xl font-extrabold">{safety.avg_response_min ?? '—'}<span className="text-sm font-semibold"> min</span></p><p className="text-xs text-slate-500">avg team dispatch</p></div>
                </div>
                <p className="mt-3 text-xs text-slate-400">From a materialized view, refreshed every 5 minutes.</p>
              </Reveal>
            )}
          </aside>
        </div>
      </div>
      <div className="h-20" />
    </motion.main>
  )
}

function Batches({ batches, onBooked }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [busy, setBusy] = useState(null)

  const book = async (b) => {
    if (!user) return navigate('/login', { state: { from: window.location.pathname } })
    setBusy(b.batch_id)
    try {
      await api('/bookings', { method: 'POST', body: { batch_id: b.batch_id } })
      toast({ tone: 'success', title: 'Seat booked!', body: `See you on ${fmtDate(b.start_time)}.` })
      onBooked()
    } catch (e) {
      if (e.code === 'TG005') {
        toast({ tone: 'error', title: 'Safety profile needed', body: e.message })
        navigate('/profile')
      } else toast({ tone: 'error', title: 'Could not book', body: e.message })
    } finally { setBusy(null) }
  }

  return (
    <div id="batches" className="card scroll-mt-28 p-5">
      <p className="flex items-center gap-2 font-bold"><CalendarDays size={18} className="text-sunrise-500" /> Upcoming batches</p>
      {!batches.length && <p className="mt-3 text-sm text-slate-500">No upcoming batches right now.</p>}
      <div className="mt-3 space-y-3">
        {batches.map((b, i) => {
          const pct = Math.round((b.seats_booked / b.capacity) * 100)
          const full = b.seats_left <= 0
          return (
            <motion.div key={b.batch_id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
              className="rounded-2xl border border-line p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-semibold">{fmtDate(b.start_time)}</p><p className="text-xs text-slate-500">Starts {fmtTime(b.start_time)} · {b.guide_name} <Star size={10} className="inline fill-amber-400 text-amber-400" /> {b.rating}</p></div>
                <p className="font-bold text-brand-700">{fmtINR(b.price_inr)}</p>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <motion.div className={`h-full rounded-full ${pct > 80 ? 'bg-sunrise-500' : 'bg-brand-500'}`} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, delay: 0.2 }} />
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className={`text-xs font-semibold ${b.seats_left <= 3 ? 'text-sunrise-600' : 'text-slate-500'}`}>{full ? 'Full' : `${b.seats_left} of ${b.capacity} seats left`}</span>
                {(!user || user.role === 'trekker') && (
                  <button onClick={() => book(b)} disabled={full || busy === b.batch_id} className="btn-primary px-3 py-1.5 text-xs">
                    {busy === b.batch_id ? <Spinner className="h-3.5 w-3.5 border-white/40 border-t-white" /> : 'Book seat'}
                  </button>
                )}
              </div>
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}

const COND = { good: 'bg-emerald-50 text-emerald-700', caution: 'bg-amber-50 text-amber-700', hazardous: 'bg-rose-50 text-rose-700', closed: 'bg-slate-800 text-white' }

function Reports({ trekId, checkpoints, initial }) {
  const { user } = useAuth()
  const toast = useToast()
  const [reports, setReports] = useState(initial)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ condition: 'caution', title: '', body: '', tags: '', checkpoint_id: '' })
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const r = await api('/reports', { method: 'POST', body: {
        trek_id: trekId, condition: form.condition, title: form.title, body: form.body,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        checkpoint_id: form.checkpoint_id ? Number(form.checkpoint_id) : null } })
      setReports([r, ...reports]); setOpen(false); setForm({ condition: 'caution', title: '', body: '', tags: '', checkpoint_id: '' })
      toast({ tone: 'success', title: 'Report posted', body: 'Saved to MongoDB. Thanks for keeping others safe.' })
    } catch (err) { toast({ tone: 'error', title: 'Could not post', body: err.message }) } finally { setBusy(false) }
  }
  const upvote = async (r) => {
    try { const { upvotes } = await api(`/reports/${r.id}/upvote`, { method: 'POST' }); setReports(reports.map((x) => x.id === r.id ? { ...x, upvotes } : x)) }
    catch (err) { toast({ tone: 'error', title: 'Log in to upvote', body: err.message }) }
  }

  return (
    <Reveal>
      <div className="flex items-end justify-between gap-4">
        <div><h2 className="text-2xl font-extrabold">Trail conditions</h2><p className="text-sm text-slate-500">Latest reports from guides and trekkers.</p></div>
        {user && <button onClick={() => setOpen((o) => !o)} className="btn-ghost"><AlertTriangle size={15} /> Report conditions</button>}
      </div>
      {open && (
        <motion.form initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} onSubmit={submit} className="card mt-4 grid gap-3 overflow-hidden p-4 sm:grid-cols-2">
          <div><label className="label">Condition</label>
            <select className="input" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
              {Object.keys(COND).map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</select></div>
          <div><label className="label">Near checkpoint</label>
            <select className="input" value={form.checkpoint_id} onChange={(e) => setForm({ ...form, checkpoint_id: e.target.value })}>
              <option value="">Whole trail</option>{checkpoints.map((c) => <option key={c.checkpoint_id} value={c.checkpoint_id}>{c.name}</option>)}</select></div>
          <div className="sm:col-span-2"><label className="label">Title</label><input className="input" required minLength={3} maxLength={140} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Details</label><textarea className="input min-h-24" required minLength={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Tags (comma separated)</label><input className="input" placeholder="slippery, monsoon" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn-primary" disabled={busy}>Post report</button></div>
        </motion.form>
      )}
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {reports.map((r, i) => (
          <motion.div key={r.id} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }} className="card p-4">
            <div className="flex items-center justify-between"><span className={`chip capitalize ${COND[r.condition]}`}>{r.condition}</span><span className="text-xs text-slate-400">{timeAgo(r.created_at)}</span></div>
            <p className="mt-2 font-semibold">{r.title}</p>
            <p className="mt-1 text-sm text-slate-600">{r.body}</p>
            <div className="mt-3 flex flex-wrap gap-1">{r.tags?.map((t) => <span key={t} className="chip bg-slate-100 text-slate-600">#{t}</span>)}</div>
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
              <span>{r.author?.name} · <span className="capitalize">{r.author?.role}</span></span>
              <button onClick={() => upvote(r)} className="flex items-center gap-1 rounded-lg px-2 py-1 transition hover:bg-slate-100 hover:text-brand-700"><ThumbsUp size={13} /> {r.upvotes}</button>
            </div>
          </motion.div>
        ))}
      </div>
    </Reveal>
  )
}
