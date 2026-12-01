const IST = 'Asia/Kolkata'

export const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST }) : '—'
export const fmtShortDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST }) : '—'
export const fmtTime = (d) => d ? new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: IST }) : '—'
export const fmtDateTime = (d) => d ? `${fmtShortDate(d)}, ${fmtTime(d)}` : '—'
export const fmtINR = (n) => n == null ? '—' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
export const fmtNum = (n) => n == null ? '—' : Number(n).toLocaleString('en-IN')

export function timeAgo(d) {
  if (!d) return 'never'
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000)
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

export function durationLabel(minutes) {
  if (minutes == null) return '—'
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60)
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`
  return h ? `${h}h ${m ? `${m}m` : ''}`.trim() : `${m}m`
}

export const titleCase = (s) => s ? s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : ''
