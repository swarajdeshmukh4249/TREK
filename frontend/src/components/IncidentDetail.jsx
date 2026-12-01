import { useState } from 'react'
import { motion } from 'framer-motion'
import { Droplet, HeartPulse, MapPin, Phone, Send, Siren, UserRound } from 'lucide-react'
import { Marker, Polyline, Tooltip } from 'react-leaflet'
import { Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { INCIDENT_EMOJI, SeverityBadge, StatusBadge } from './badges'
import { BaseMap, FitBounds, incidentIcon, teamIcon } from './maps'
import { useToast } from './Toast'
import { Loading } from './ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { fmtDateTime, fmtTime, titleCase } from '../lib/format'
import { useApi, useLiveEvents } from '../lib/hooks'

const NEXT = { open: [], dispatched: ['en_route'], en_route: ['on_scene'], on_scene: ['resolved'] }

/** Everything about one incident: medical card, map trail, nearest teams, timeline, actions. */
export default function IncidentDetail({ id, compact = false }) {
  const { user } = useAuth()
  const toast = useToast()
  const { data, loading, reload } = useApi(id ? `/incidents/${id}` : null, { intervalMs: 8000 })
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useLiveEvents((ev) => { if (ev.incident_id === Number(id)) reload() })

  if (loading || !data) return <Loading label="Loading incident" />
  const { incident: inc, trekker: t, contacts, assignments, nearest_teams: teams, timeline, track, vitals, sql_nearest_check: sqlNearest } = data
  const closed = ['resolved', 'false_alarm'].includes(inc.status)
  const isAdmin = user?.role === 'admin'

  const act = async (fn, okTitle) => {
    setBusy(true)
    try { await fn(); toast({ tone: 'success', title: okTitle }); reload() }
    catch (e) { toast({ tone: 'error', title: 'Action failed', body: e.message }) } finally { setBusy(false) }
  }
  const dispatch = (team) => act(() => api(`/incidents/${id}/dispatch`, { method: 'POST', body: { team_id: team.team_id } }), `${team.name} dispatched`)
  const setStatus = (status) => act(() => api(`/incidents/${id}/status`, { method: 'POST', body: { status } }), `Marked ${titleCase(status)}`)
  const addNote = (e) => { e.preventDefault(); if (!note.trim()) return; act(() => api(`/incidents/${id}/notes`, { method: 'POST', body: { note } }).then(() => setNote('')), 'Note added') }

  const points = [[inc.lat, inc.lng], ...track.map((p) => [p.lat, p.lng]), ...teams.slice(0, 1).map((tm) => [tm.lat, tm.lng])]
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-2xl font-extrabold">{INCIDENT_EMOJI[inc.type]} {titleCase(inc.type)} · {inc.trekker_name}</p>
          <p className="text-sm text-slate-500">{inc.trek_name} · opened {fmtDateTime(inc.opened_at)} · {inc.age_minutes} min {closed ? 'to close' : 'ago'}</p>
        </div>
        <div className="flex gap-1.5"><SeverityBadge severity={inc.severity} /><StatusBadge status={inc.status} /></div>
      </div>
      <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm">{inc.description}</p>

      <div className={`grid gap-4 ${compact ? '' : 'lg:grid-cols-2'}`}>
        <div className="card overflow-hidden">
          <div className="h-64">
            <BaseMap>
              <FitBounds points={points} fitKey={id} maxZoom={14} />
              {track.length > 1 && <Polyline positions={track.map((p) => [p.lat, p.lng])} pathOptions={{ color: '#6366f1', weight: 3 }} />}
              {inc.lat != null && <Marker position={[inc.lat, inc.lng]} icon={incidentIcon}><Tooltip>Incident location</Tooltip></Marker>}
              {teams.slice(0, 3).map((tm) => <Marker key={tm.team_id} position={[tm.lat, tm.lng]} icon={teamIcon(false)}><Tooltip>{tm.name} · {tm.distance_km} km</Tooltip></Marker>)}
            </BaseMap>
          </div>
          {vitals.length > 1 && (
            <div className="border-t border-line p-3">
              <p className="text-xs font-bold text-slate-500">SpO2 & heart rate (last 2 h, MongoDB time-series)</p>
              <ResponsiveContainer width="100%" height={90}>
                <LineChart data={vitals.map((v) => ({ ...v, t: fmtTime(v.ts) }))}>
                  <XAxis dataKey="t" hide /><YAxis hide domain={['dataMin - 5', 'dataMax + 5']} />
                  <RTooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                  <Line type="monotone" dataKey="spo2" stroke="#0ea5e9" dot={false} strokeWidth={2} name="SpO2 %" />
                  <Line type="monotone" dataKey="heart_rate" stroke="#f43f5e" dot={false} strokeWidth={2} name="Heart rate" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card p-4">
          <p className="flex items-center gap-2 font-bold"><UserRound size={16} className="text-brand-600" /> Medical card</p>
          {t && (
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Info icon={Droplet} v={t.blood_group} k="Blood" /><Info icon={HeartPulse} v={t.last_spo2 ? `${t.last_spo2}%` : '—'} k="SpO2 now" /><Info icon={MapPin} v={t.last_altitude_m ? `${t.last_altitude_m} m` : '—'} k="Altitude" />
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-1">
            {[...(t?.conditions ?? []), ...(t?.allergies ?? []).map((a) => `allergic: ${a}`), ...(t?.has_heart_condition ? ['heart condition'] : [])]
              .map((c) => <span key={c} className="chip bg-amber-50 text-amber-800">{c}</span>)}
            {t?.medications && <span className="chip bg-sky-50 text-sky-700">💊 {t.medications}</span>}
          </div>
          <p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-400">Contacts</p>
          <div className="mt-1 space-y-1 text-sm">
            <p><Phone size={12} className="inline text-slate-400" /> Trekker {inc.trekker_phone}</p>
            <p><Phone size={12} className="inline text-slate-400" /> Guide {t?.guide_name} · {t?.guide_phone}</p>
            {contacts.map((c) => <p key={c.phone}><Phone size={12} className="inline text-slate-400" /> {c.name} ({c.relation}){c.is_primary ? ' · primary' : ''} · {c.phone}</p>)}
          </div>
        </div>
      </div>

      {!closed && (
        <div className="card p-4">
          {assignments.length > 0 && (
            <div className="mb-4 space-y-2">
              {assignments.map((a) => (
                <div key={a.assignment_id} className="flex items-center gap-3 rounded-xl bg-blue-50 px-3 py-2 text-sm">
                  <Siren size={16} className="text-blue-600" /><span className="flex-1 font-semibold">{a.team_name}</span>
                  <span className="text-slate-600">{a.distance_km} km · ETA {a.eta_minutes} min · {a.contact_phone}</span>
                </div>
              ))}
            </div>
          )}
          {isAdmin && (
            <>
              <p className="text-sm font-bold">Nearest available teams <span className="font-normal text-slate-400">(MongoDB $geoNear{sqlNearest ? `, SQL check: ${sqlNearest.name}` : ''})</span></p>
              <div className={`mt-2 grid gap-2 ${compact ? '' : 'sm:grid-cols-2'}`}>
                {teams.filter((tm) => tm.distance_km <= 300).map((tm, i) => (
                  <motion.div key={tm.team_id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                    className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
                    <div><p className="text-sm font-semibold">{tm.name}</p><p className="text-xs text-slate-500">{tm.distance_km} km · ETA {tm.eta_minutes} min · {tm.specialization}</p></div>
                    <button disabled={busy} onClick={() => dispatch(tm)} className="btn-primary px-3 py-1.5 text-xs"><Send size={12} /> Dispatch</button>
                  </motion.div>
                ))}
                {!teams.some((tm) => tm.distance_km <= 300) && <p className="text-sm text-slate-500">No available team within 300 km. Call the state SDRF.</p>}
              </div>
            </>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {(NEXT[inc.status] ?? []).map((s) => <button key={s} disabled={busy} onClick={() => setStatus(s)} className="btn-accent">{titleCase(s)}</button>)}
            {inc.status !== 'open' && <button disabled={busy} onClick={() => setStatus('resolved')} className="btn-primary">Resolve</button>}
            <button disabled={busy} onClick={() => setStatus('false_alarm')} className="btn-ghost">False alarm</button>
          </div>
        </div>
      )}

      <div className="card p-4">
        <p className="font-bold">Timeline <span className="text-xs font-normal text-slate-400">(MongoDB incident_timeline)</span></p>
        <ol className="mt-3 space-y-0">
          {timeline.map((e, i) => (
            <motion.li key={`${e.ts}-${i}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="relative flex gap-3 pb-4 last:pb-0">
              {i < timeline.length - 1 && <span className="absolute left-[7px] top-4 h-full w-0.5 bg-slate-200" />}
              <span className={`z-10 mt-1 h-4 w-4 shrink-0 rounded-full border-2 border-white ${e.event === 'resolved' ? 'bg-emerald-500' : e.event === 'opened' ? 'bg-rose-500' : 'bg-indigo-400'} shadow`} />
              <div className="text-sm"><p><b>{titleCase(e.event)}</b> <span className="text-slate-400">· {fmtTime(e.ts)}{e.actor?.name ? ` · ${e.actor.name}` : ''}</span></p>{e.note && <p className="text-slate-600">{e.note}</p>}</div>
            </motion.li>
          ))}
        </ol>
        {!closed && (
          <form onSubmit={addNote} className="mt-3 flex gap-2">
            <input className="input" placeholder="Add a note for the timeline…" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn-ghost" disabled={busy}>Add</button>
          </form>
        )}
      </div>
    </div>
  )
}

const Info = ({ icon: Icon, v, k }) => (
  <div className="rounded-xl bg-slate-50 p-2"><Icon size={14} className="mx-auto text-rose-500" /><p className="mt-1 font-bold">{v}</p><p className="text-[10px] text-slate-500">{k}</p></div>
)
