import { lazy, Suspense, useEffect } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import { Loading } from './components/ui'
import { useAuth } from './lib/auth'
import Landing from './pages/Landing'
import { Login, Register } from './pages/Auth'

const Credits = lazy(() => import('./pages/Credits'))

function ScrollManager() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) { setTimeout(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }), 80); return }
    window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

export function RequireRole({ roles, children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />
  return children
}

const FULL_BLEED = ['/control']

export default function App() {
  const location = useLocation()
  const bare = ['/login', '/register'].includes(location.pathname)
  const fullBleed = FULL_BLEED.some((p) => location.pathname.startsWith(p))
  return (
    <>
      <ScrollManager />
      {!bare && <Navbar />}
      <Suspense fallback={<Loading />}>
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/credits" element={<Credits />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AnimatePresence>
      </Suspense>
      {!bare && !fullBleed && <Footer />}
    </>
  )
}
