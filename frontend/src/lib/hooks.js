import { useCallback, useEffect, useRef, useState } from 'react'
import { api, tokenStore } from './api'

/** Fetch `path` on mount and every `intervalMs` (if given). Returns { data, error, loading, reload }. */
export function useApi(path, { intervalMs, enabled = true } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: !!path && enabled })
  const pathRef = useRef(path)
  pathRef.current = path

  const reload = useCallback(async () => {
    if (!pathRef.current || !enabled) return
    try {
      const data = await api(pathRef.current)
      setState({ data, error: null, loading: false })
    } catch (error) {
      setState((s) => ({ ...s, error, loading: false }))
    }
  }, [enabled])

  useEffect(() => {
    setState((s) => ({ ...s, loading: !!path && enabled }))
    reload()
    if (!intervalMs) return
    const id = setInterval(() => { if (!document.hidden) reload() }, intervalMs)
    return () => clearInterval(id)
  }, [path, intervalMs, enabled, reload])

  return { ...state, reload }
}

/** Live events from PostgreSQL LISTEN/NOTIFY via Server-Sent Events. */
export function useLiveEvents(onEvent, enabled = true) {
  const handler = useRef(onEvent)
  handler.current = onEvent
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    const token = tokenStore.get()
    if (!enabled || !token) return
    const es = new EventSource(`/api/events/stream?token=${encodeURIComponent(token)}`)
    const kinds = ['incident', 'alert', 'risk', 'dispatch', 'checkin']
    const listener = (e) => { try { handler.current?.(JSON.parse(e.data)) } catch { /* ignore bad event */ } }
    kinds.forEach((k) => es.addEventListener(k, listener))
    es.addEventListener('hello', () => setConnected(true))
    es.onerror = () => setConnected(false)
    return () => { kinds.forEach((k) => es.removeEventListener(k, listener)); es.close(); setConnected(false) }
  }, [enabled])

  return connected
}
