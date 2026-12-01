import { useEffect, useState } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, TileLayer } from 'react-leaflet'

// Satellite imagery inside the phone (Esri World Imagery, attribution shown).
const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

export const KALSUBAI = [
  { name: 'Bari', lat: 19.6146, lng: 73.7276 },
  { name: 'Temple', lat: 19.6108, lng: 73.7221 },
  { name: 'Ladders', lat: 19.6063, lng: 73.7165 },
  { name: 'Tea stall', lat: 19.6032, lng: 73.7123 },
  { name: 'Summit', lat: 19.6011, lng: 73.7097 },
]
export const KEDARKANTHA = [
  { name: 'Sankri', lat: 31.0795, lng: 78.1890 },
  { name: 'Juda Ka Talab', lat: 31.0580, lng: 78.1840 },
  { name: 'Base camp', lat: 31.0365, lng: 78.1795 },
  { name: 'Summit', lat: 31.0228, lng: 78.1747 },
]

const pin = (n, label, done) => L.divIcon({
  className: '',
  iconSize: [0, 0],
  html: `<div class="phone-pin ${done ? 'done' : ''}">${label ? `<span>${label}</span>` : ''}<b>${n}</b></div>`,
})
const avatar = (initials, ring = '#10b981', bg = '#0f766e') => L.divIcon({
  className: 'tg-marker', iconSize: [0, 0],
  html: `<div class="phone-avatar" style="--ring:${ring};background:${bg}">${initials}</div>`,
})
const teamIcon = L.divIcon({ className: 'tg-marker', iconSize: [0, 0], html: '<div class="phone-team">✚</div>' })

function lerpRoute(route, t) {
  const seg = Math.min(route.length - 2, Math.floor(t * (route.length - 1)))
  const f = t * (route.length - 1) - seg
  const a = route[seg], b = route[seg + 1]
  return [a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f]
}

/**
 * mode: 'live'   — trekkers walking the Kalsubai route
 *       'rescue' — a rescue team moving towards a stranded trekker on Kedarkantha
 */
export default function PhoneMap({ mode = 'live', doneUpTo = 2, height = '100%' }) {
  const route = mode === 'rescue' ? KEDARKANTHA : KALSUBAI
  const [t, setT] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setT((v) => (v + 0.012) % 1), 220)
    return () => clearInterval(id)
  }, [])

  const line = route.map((p) => [p.lat, p.lng])
  const walkers = mode === 'live'
    ? [{ id: 'AK', t: 0.42 + t * 0.12, bg: '#7c3aed' }, { id: 'RP', t: 0.33 + t * 0.12, bg: '#0891b2' },
       { id: 'SN', t: 0.5 + t * 0.12, ring: '#f59e0b', bg: '#db2777' }]
    : []
  const stranded = mode === 'rescue' ? [31.0462, 78.1873] : null
  const teamPos = mode === 'rescue'
    ? [31.0795 + (31.0462 - 31.0795) * Math.min(1, t * 1.6), 78.1890 + (78.1873 - 78.1890) * Math.min(1, t * 1.6)]
    : null

  return (
    <div style={{ height }} className="relative w-full">
      <MapContainer bounds={mode === 'rescue' ? [...line, stranded] : line} boundsOptions={{ padding: [36, 36] }}
        zoomControl={false} attributionControl={false}
        dragging={false} scrollWheelZoom={false} doubleClickZoom={false} touchZoom={false} keyboard={false}
        boxZoom={false} className="h-full w-full">
        <TileLayer url={SAT} />
        <Polyline positions={line} pathOptions={{ color: '#ffffff', weight: 3, dashArray: '2 7', lineCap: 'round', className: 'route-march' }} />
        {route.map((p, i) => (
          <Marker key={p.name} position={[p.lat, p.lng]} icon={pin(i + 1, i === 0 || i === route.length - 1 || i === doneUpTo ? p.name : '', i <= doneUpTo)} />
        ))}
        {walkers.map((w) => <Marker key={w.id} position={lerpRoute(route, Math.min(0.98, w.t))} icon={avatar(w.id, w.ring, w.bg)} />)}
        {stranded && <Marker position={stranded} icon={avatar('MA', '#ef4444', '#b91c1c')} />}
        {teamPos && <Polyline positions={[[31.0795, 78.1890], stranded]} pathOptions={{ color: '#60a5fa', weight: 3, dashArray: '1 8', lineCap: 'round' }} />}
        {teamPos && <Marker position={teamPos} icon={teamIcon} />}
      </MapContainer>
      <span className="pointer-events-none absolute bottom-1 right-2 z-[500] text-[8px] text-white/70">Imagery © Esri</span>
    </div>
  )
}
