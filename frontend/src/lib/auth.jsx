import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, tokenStore } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(!!tokenStore.get())

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) { setUser(null); setLoading(false); return null }
    try { const me = await api('/auth/me'); setUser(me); return me }
    catch { tokenStore.set(null); setUser(null); return null }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    const onLogout = () => setUser(null)
    window.addEventListener('tg:logout', onLogout)
    return () => window.removeEventListener('tg:logout', onLogout)
  }, [])

  const login = useCallback(async (email, password) => {
    const s = await api('/auth/login', { method: 'POST', body: { email, password } })
    tokenStore.set(s.token)
    return refresh()
  }, [refresh])

  const register = useCallback(async (body) => {
    const s = await api('/auth/register', { method: 'POST', body })
    tokenStore.set(s.token)
    return refresh()
  }, [refresh])

  const logout = useCallback(() => { tokenStore.set(null); setUser(null) }, [])

  const value = useMemo(() => ({ user, loading, login, register, logout, refresh }), [user, loading, login, register, logout, refresh])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

export const homeFor = (role) => ({ admin: '/control', rescuer: '/rescue', guide: '/guide', trekker: '/dashboard' }[role] ?? '/')
