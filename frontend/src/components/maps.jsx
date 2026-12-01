import { useEffect } from 'react'
import L from 'leaflet'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'

// Esri World Topographic map: free, no API key, shows terrain and contours (good for treks).
const TOPO = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'
const ATTRIB = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, FAO, NOAA, USGS, &copy; OpenStreetMap contributors'

/** Light basemap used across the app. */
export function BaseMap({ children, center = [24, 78], zoom = 5, className = 'h-full w-full', ...rest }) {
  return (
    <MapContainer center={center} zoom={zoom} className={className} zoomControl={false} {...rest}>
      <TileLayer url={TOPO} attribution={ATTRIB} maxZoom={18} />
      {children}
    </MapContainer>
  )
}

/** Fit the map to some points once (or whenever `fitKey` changes). */
export function FitBounds({ points, fitKey, padding = 40, maxZoom = 15 }) {
  const map = useMap()
  useEffect(() => {
    const pts = (points ?? []).filter((p) => p && p[0] != null && p[1] != null)
    if (pts.length === 1) map.setView(pts[0], Math.min(maxZoom, 14))
    else if (pts.length > 1) map.fitBounds(pts, { padding: [padding, padding], maxZoom })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey])
  return null
}

export function FlyTo({ to, zoom = 14 }) {
  const map = useMap()
  useEffect(() => { if (to?.[0] != null) map.flyTo(to, zoom, { duration: 1.1 }) }, [to?.[0], to?.[1]]) // eslint-disable-line
  return null
}

export const trekkerIcon = (band = 'green', { selected = false, me = false } = {}) => L.divIcon({
  className: 'tg-marker', iconSize: [18, 18], iconAnchor: [9, 9],
  html: `<div class="tg-dot ${me ? 'me' : band} ${selected ? 'selected' : ''}"></div>`,
})

export const teamIcon = (busy) => L.divIcon({
  className: 'tg-marker', iconSize: [26, 26], iconAnchor: [13, 13],
  html: `<div class="tg-team ${busy ? 'busy' : ''}">✚</div>`,
})

export const checkpointIcon = (seq, { done = false, summit = false } = {}) => L.divIcon({
  className: '', iconSize: [22, 22], iconAnchor: [11, 11],
  html: `<div class="tg-cp ${done ? 'done' : ''} ${summit ? 'summit' : ''}">${summit ? '▲' : seq}</div>`,
})

export const incidentIcon = L.divIcon({
  className: '', iconSize: [30, 30], iconAnchor: [15, 15],
  html: '<div class="tg-incident">!</div>',
})
