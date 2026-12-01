import { useCallback, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CloudLightning, Layers, MousePointerClick, Radio, Siren, X } from 'lucide-react'
import { Marker, Polygon, Polyline, Tooltip, useMapEvents } from 'react-leaflet'
import { INCIDENT_EMOJI, RiskBadge, SeverityBadge, StatusBadge } from '../components/badges'
import IncidentDetail from '../components/IncidentDetail'
import { BaseMap, FitBounds, incidentIcon, teamIcon, trekkerIcon } from '../components/maps'
import { useToast } from '../components/Toast'
import { Loading } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { timeAgo, titleCase } from '../lib/format'
import { useApi, useLiveEvents } from '../lib/hooks'

const SCENARIOS = [
  ['off_route', '🧭 Wander off route'], ['low_spo2', '🫁 Oxygen drops'], ['signal_lost', '📵 Lose signal'],
  ['stopped', '🛑 Stop moving'], ['sos', '🆘 Press SOS'], ['normal', '✅ Back to normal'],
]
const ZONE_COLORS = { critical: '#dc2626', warning: '#f59e0b', info: '#0ea5e9' }

export default function ControlRoom() {
  const { user } = useAuth()
  const toast = useToast()
  const { data, loading, reload } = useApi('/control/live', { intervalMs: 4000 })
  const alerts = useApi('/control/alerts?limit=40', { intervalMs: 20000 })
  const [panel, setPanel] = useState(null) // {kind:'trekker'|'incident', id}
  const [tab, setTab] = useState('incidents')
  const [drawing, setDrawing] = useState(null) // null | [[lat,lng],...]
  const [layers, setLayers] = useState({ teams: true, zones: true, routes: true })
  const [focus, setFocus] = useState(null) // trek_id or null = everything
  const isAdmin = user?.role === 'admin'

  const onEvent = useCallback((ev) => {
    reload(); alerts.reload()
    if (ev.kind === 'incident' && ev.action === 'opened') {
      toast({ tone: ev.severity === 'critical' ? 'critical' : 'info', title: `${INCIDENT_EMOJI[ev.type] ?? '⚠️'} New ${titleCase(ev.type)} incident`, body: `Booking #${ev.booking_id}. Click it in the list to respond.`, duration: 8000 })
    } else if (ev.kind === 'risk' && ev.to === 'red') {
      toast({ tone: 'critical', title: 'Trekker turned red', body: `Booking #${ev.booking_id} · score ${ev.score}` })
    }
  }, [reload, alerts, toast])
  const connected = useLiveEvents(onEvent)

  const allPoints = useMemo(() => (data?.routes ?? []).filter((r) => !focus || r.trek_id === focus)
    .flatMap((r) => r.route.map((p) => [p.lat, p.lng])), [data?.routes, focus])
  if (loading || !data) return <div className="pt-28"><Loading label="Connecting to the control room" /></div>

  const selectedTrekker = panel?.kind === 'trekker' ? data.trekkers.find((t) => t.booking_id === panel.id) : null
  const unacked = (alerts.data ?? []).filter((a) => !a.acknowledged_at)

  return (
    <div className="fixed inset-0 top-0 flex pt-[76px]">
      {/* ---------- left sidebar ---------- */}
      <aside className="z-[500] flex w-[360px] shrink-0 flex-col border-r border-line bg-white/95 backdrop-blur">
        <div className="border-b border-line p-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-extrabold">Control room</h1>
            <span className={`chip ${connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              <Radio size={12} className={connected ? 'animate-pulse' : ''} /> {connected ? 'Live' : 'Polling'}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[['green', 'On track', 'bg-emerald-500'], ['amber', 'Watch', 'bg-amber-500'], ['red', 'At risk', 'bg-rose-500']].map(([band, label, dot]) => (
              <div key={band} className="rounded-xl border border-line p-2.5">
                <motion.p key={data.summary[band]} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className="text-2xl font-extrabold">{data.summary[band]}</motion.p>
                <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500"><span className={`h-2 w-2 rounded-full ${dot}`} />{label}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="flex gap-1 border-b border-line px-3 pt-2">
          {[['incidents', `Incidents (${data.incidents.length})`], ['alerts', `Alerts (${unacked.length})`], ['trekkers', `People (${data.trekkers.length})`]].map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`relative px-3 pb-2.5 pt-1 text-sm font-semibold ${tab === k ? 'text-slate-900' : 'text-slate-500'}`}>
              {label}{tab === k && <motion.span layoutId="cr-tab" className="absolute inset-x-1 bottom-0 h-0.5 rounded bg-slate-900" />}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <AnimatePresence mode="popLayout">
            {tab === 'incidents' && (data.incidents.length ? data.incidents.map((i) => (
              <motion.button layout key={i.incident_id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                onClick={() => setPanel({ kind: 'incident', id: i.incident_id })}
                className={`mb-2 w-full rounded-2xl border p-3 text-left transition hover:shadow-[var(--shadow-soft)] ${i.severity === 'critical' ? 'border-rose-200 bg-rose-50' : 'border-line bg-white'} ${panel?.id === i.incident_id ? 'ring-2 ring-slate-900' : ''}`}>
                <div className="flex items-center justify-between gap-2"><p className="font-bold">{INCIDENT_EMOJI[i.type]} {titleCase(i.type)}</p><StatusBadge status={i.status} /></div>
                <p className="text-sm text-slate-700">{i.trekker_name}</p>
                <p className="text-xs text-slate-500">{i.trek_name} · {i.age_minutes} min ago{i.assigned_teams ? ` · ${i.assigned_teams}` : ''}</p>
              </motion.button>
            )) : <p className="py-10 text-center text-sm text-slate-500">No open incidents. All quiet. 🌄</p>)}
            {tab === 'alerts' && (
              <>
                {unacked.some((a) => a.severity === 'info') && (
                  <button onClick={async () => { await api('/control/alerts/ack-all', { method: 'POST' }); alerts.reload() }} className="btn-ghost mb-2 w-full py-1.5 text-xs">Acknowledge all info alerts</button>
                )}
                {(alerts.data ?? []).map((a) => (
                  <motion.div layout key={a.alert_id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}
                    className={`mb-2 rounded-2xl border p-3 ${a.acknowledged_at ? 'border-line bg-white opacity-60' : 'border-amber-200 bg-amber-50/60'}`}>
                    <div className="flex items-center justify-between gap-2"><p className="text-sm font-bold">{a.title}</p><SeverityBadge severity={a.severity} /></div>
                    <p className="text-xs text-slate-600">{a.message}</p>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                      <span>{timeAgo(a.created_at)}</span>
                      {!a.acknowledged_at
                        ? <button onClick={async () => { await api(`/control/alerts/${a.alert_id}/ack`, { method: 'POST' }); alerts.reload() }} className="font-semibold text-slate-700 hover:underline">Acknowledge</button>
                        : <span>✓ {a.acknowledged_by_name}</span>}
                    </div>
                  </motion.div>
                ))}
              </>
            )}
            {tab === 'trekkers' && data.trekkers.map((t) => (
              <button key={t.booking_id} onClick={() => setPanel({ kind: 'trekker', id: t.booking_id })}
                className={`mb-1.5 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50 ${panel?.id === t.booking_id ? 'bg-slate-100' : ''}`}>
                <span className={`h-2.5 w-2.5 rounded-full ${t.risk_band === 'red' ? 'bg-rose-500' : t.risk_band === 'amber' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{t.full_name}</span><span className="block truncate text-xs text-slate-500">{t.trek_name} · {t.current_checkpoint ?? 'start'}</span></span>
                <span className="text-sm font-bold">{t.risk_score}</span>
              </button>
            ))}
          </AnimatePresence>
        </div>
      </aside>

      {/* ---------- map ---------- */}
      <div className="relative flex-1">
        <BaseMap center={[24, 77]} zoom={5} className={`h-full w-full ${drawing ? 'cursor-crosshair' : ''}`}>
          <FitBounds points={allPoints} fitKey={`${focus}-${allPoints.length > 0}`} padding={60} />
          {drawing && <DrawZone points={drawing} onAdd={(p) => setDrawing([...drawing, p])} />}
          {layers.routes && data.routes.map((r) => (
            <Polyline key={r.trek_id} positions={r.route.map((p) => [p.lat, p.lng])} pathOptions={{ color: '#059669', weight: 3, opacity: 0.7, dashArray: '2 8', lineCap: 'round' }} />
          ))}
          {layers.zones && data.zones.map((z) => (
            <Polygon key={z.zone_id} positions={z.area.coordinates[0].map(([lng, lat]) => [lat, lng])}
              pathOptions={{ color: ZONE_COLORS[z.severity], fillColor: ZONE_COLORS[z.severity], fillOpacity: 0.18, weight: 2, dashArray: '6 6' }}>
              <Tooltip sticky>⛈️ {z.name}</Tooltip>
            </Polygon>
          ))}
          {layers.teams && data.teams.map((t) => (
            <Marker key={t.team_id} position={[t.base_lat, t.base_lng]} icon={teamIcon(!t.is_available)}><Tooltip>{t.name} · {t.is_available ? 'available' : 'on mission'}</Tooltip></Marker>
          ))}
          {data.trekkers.filter((t) => t.last_lat != null).map((t) => (
            <Marker key={t.booking_id} position={[t.last_lat, t.last_lng]} icon={trekkerIcon(t.risk_band, { selected: panel?.id === t.booking_id })}
              zIndexOffset={t.risk_band === 'red' ? 1000 : t.risk_band === 'amber' ? 500 : 0}
              eventHandlers={{ click: () => setPanel({ kind: 'trekker', id: t.booking_id }) }}>
              <Tooltip direction="top" offset={[0, -8]}>{t.full_name} · {t.risk_score}</Tooltip>
            </Marker>
          ))}
          {data.incidents.filter((i) => i.lat != null).map((i) => (
            <Marker key={`i${i.incident_id}`} position={[i.lat, i.lng]} icon={incidentIcon} zIndexOffset={2000}
              eventHandlers={{ click: () => setPanel({ kind: 'incident', id: i.incident_id }) }} />
          ))}
          {drawing?.length > 0 && <Polygon positions={drawing} pathOptions={{ color: '#7c3aed', dashArray: '4 6', fillOpacity: 0.1 }} />}
        </BaseMap>

        {/* map toolbar */}
        <div className="absolute left-4 top-4 z-[500] flex gap-2">
          <div className="flex gap-1 rounded-2xl bg-white/95 p-1 shadow-[var(--shadow-soft)] backdrop-blur">
            {[['routes', 'Routes'], ['teams', 'Teams'], ['zones', 'Zones']].map(([k, label]) => (
              <button key={k} onClick={() => setLayers({ ...layers, [k]: !layers[k] })}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${layers[k] ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
                <Layers size={11} className="mr-1 inline" />{label}
              </button>
            ))}
          </div>
          {isAdmin && !drawing && (
            <button onClick={() => { setDrawing([]); setPanel(null) }} className="flex items-center gap-1.5 rounded-2xl bg-white/95 px-3 text-xs font-semibold shadow-[var(--shadow-soft)] backdrop-blur hover:bg-white">
              <CloudLightning size={14} className="text-violet-600" /> Draw weather zone
            </button>
          )}
        </div>
        <div className="absolute bottom-6 left-4 z-[500] flex max-w-[calc(100%-2rem)] flex-wrap gap-1 rounded-2xl bg-white/95 p-1 shadow-[var(--shadow-soft)] backdrop-blur">
          {[{ trek_id: null, name: 'All trails' }, ...data.routes].map((r) => (
            <button key={r.trek_id ?? 'all'} onClick={() => setFocus(r.trek_id)}
              className={`relative rounded-xl px-3 py-1.5 text-xs font-semibold transition ${focus === r.trek_id ? 'text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              {focus === r.trek_id && <motion.span layoutId="focus-pill" className="absolute inset-0 rounded-xl bg-brand-600" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
              <span className="relative">{r.name.replace(/ (Winter Trek|Crossover|Ridge|Peak)$/, '')}</span>
            </button>
          ))}
        </div>
        {drawing && <ZoneForm points={drawing} onCancel={() => setDrawing(null)} onDone={(n) => { setDrawing(null); reload(); toast({ tone: 'info', title: 'Weather zone active', body: `${n} trekker(s) inside it right now.` }) }} />}

        {/* right panel */}
        <AnimatePresence>
          {panel && (
            <motion.div key={`${panel.kind}-${panel.id}`} initial={{ x: 480, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 480, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 30 }}
              className="absolute bottom-4 right-4 top-4 z-[600] w-[min(460px,calc(100%-2rem))] overflow-y-auto rounded-3xl border border-line bg-white p-5 shadow-[var(--shadow-lift)]">
              <button onClick={() => setPanel(null)} className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200" aria-label="Close"><X size={16} /></button>
              {panel.kind === 'incident' && <IncidentDetail id={panel.id} compact />}
              {panel.kind === 'trekker' && selectedTrekker && <TrekkerPanel t={selectedTrekker} isAdmin={isAdmin} onIncident={(id) => setPanel({ kind: 'incident', id })} reload={reload} />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function DrawZone({ onAdd }) {
  useMapEvents({ click: (e) => onAdd([e.latlng.lat, e.latlng.lng]) })
  return null
}

function ZoneForm({ points, onCancel, onDone }) {
  const toast = useToast()
  const [form, setForm] = useState({ name: '', hazard: 'storm', severity: 'warning', hours: 6 })
  const save = async () => {
    try {
      const r = await api('/weather-zones', { method: 'POST', body: { ...form, hours: Number(form.hours), coordinates: points.map(([lat, lng]) => [lng, lat]) } })
      onDone(r.affected_trekkers.length)
    } catch (e) { toast({ tone: 'error', title: 'Could not create zone', body: e.message }) }
  }
  return (
    <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      className="absolute bottom-6 left-1/2 z-[600] w-[min(560px,calc(100%-2rem))] -translate-x-1/2 rounded-3xl border border-line bg-white p-4 shadow-[var(--shadow-lift)]">
      <p className="flex items-center gap-2 text-sm font-bold"><MousePointerClick size={16} className="text-violet-600" /> Click the map to outline the zone ({points.length} points)</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-4">
        <input className="input sm:col-span-2" placeholder="Zone name, e.g. Thunderstorm over Triund" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className="input" value={form.hazard} onChange={(e) => setForm({ ...form, hazard: e.target.value })}>
          {['storm', 'heavy_rain', 'snowfall', 'landslide', 'avalanche', 'heatwave'].map((h) => <option key={h} value={h}>{titleCase(h)}</option>)}</select>
        <select className="input" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
          <option value="warning">Warning</option><option value="critical">Critical</option></select>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-slate-500">Stored in PostgreSQL, mirrored to MongoDB for $geoWithin.</span>
        <button onClick={onCancel} className="btn-ghost">Cancel</button>
        <button onClick={save} disabled={points.length < 3 || form.name.length < 3} className="btn-primary">Activate zone</button>
      </div>
    </motion.div>
  )
}

function TrekkerPanel({ t, isAdmin, onIncident, reload }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const scenario = async (s) => {
    setBusy(true)
    try { await api('/sim/scenario', { method: 'POST', body: { booking_id: t.booking_id, scenario: s } }); toast({ tone: 'info', title: `Scenario: ${titleCase(s)}`, body: `${t.full_name}. Watch the risk engine react within ~10 s.` }); reload() }
    catch (e) { toast({ tone: 'error', title: 'Simulator', body: e.message }) } finally { setBusy(false) }
  }
  const openIncident = async () => {
    setBusy(true)
    try { const r = await api('/incidents', { method: 'POST', body: { booking_id: t.booking_id, type: 'medical', severity: 'warning', description: 'Opened manually from the control room' } }); onIncident(r.incident_id) }
    catch (e) { toast({ tone: 'error', title: 'Could not open incident', body: e.message }) } finally { setBusy(false) }
  }
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Trekker</p>
      <p className="text-2xl font-extrabold">{t.full_name}</p>
      <p className="text-sm text-slate-500">{t.trek_name} · guide {t.guide_name}</p>
      <div className="mt-4 flex items-center gap-3"><RiskBadge band={t.risk_band} score={t.risk_score} /><span className="text-xs text-slate-500">last ping {timeAgo(t.last_ping_at)}</span></div>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[['SpO2', t.last_spo2 ? `${t.last_spo2}%` : '—'], ['Heart', t.last_heart_rate ?? '—'], ['Altitude', t.last_altitude_m ? `${t.last_altitude_m} m` : '—'],
          ['Blood', t.blood_group], ['Progress', `${t.current_seq}/${t.total_checkpoints}`], ['Medical flags', t.has_medical_flags ? 'Yes' : 'None']].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 p-2.5"><p className="font-bold">{v}</p><p className="text-[11px] text-slate-500">{k}</p></div>
        ))}
      </div>
      {(t.risk_reasons ?? []).length > 0 && <div className="mt-4 space-y-1.5">{t.risk_reasons.map((r) => <p key={r} className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700">⚠️ {r}</p>)}</div>}
      {isAdmin && (
        <>
          <button onClick={openIncident} disabled={busy} className="btn-danger mt-5 w-full"><Siren size={15} /> Open incident</button>
          <div className="mt-6 rounded-2xl border border-dashed border-violet-300 bg-violet-50/50 p-4">
            <p className="text-sm font-bold text-violet-900">Demo controls (simulator)</p>
            <p className="text-xs text-violet-700">Make something happen to this trekker and watch the risk engine respond.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {SCENARIOS.map(([k, label]) => <button key={k} disabled={busy} onClick={() => scenario(k)} className="rounded-xl bg-white px-3 py-2 text-left text-xs font-semibold shadow-sm transition hover:-translate-y-0.5 hover:shadow">{label}</button>)}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

