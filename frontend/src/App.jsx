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
const Explore = lazy(() => import('./pages/Explore'))
const TrekDetail = lazy(() => import('./pages/TrekDetail'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Trips = lazy(() => import('./pages/Trips'))
const Profile = lazy(() => import('./pages/Profile'))
const ControlRoom = lazy(() => import('./pages/ControlRoom'))
const Analytics = lazy(() => import('./pages/Analytics'))
const Lab = lazy(() => import('./pages/Lab'))
const GuideHome = lazy(() => import('./pages/Guide').then((m) => ({ default: m.GuideHome })))
const GuideBatch = lazy(() => import('./pages/Guide').then((m) => ({ default: m.GuideBatch })))
const IncidentBoard = lazy(() => import('./pages/Incidents').then((m) => ({ default: m.IncidentBoard })))
const IncidentPage = lazy(() => import('./pages/Incidents').then((m) => ({ default: m.IncidentPage })))
const RescueHome = lazy(() => import('./pages/Incidents').then((m) => ({ default: m.RescueHome })))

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
            <Route path="/treks" element={<Explore />} />
            <Route path="/treks/:slug" element={<TrekDetail />} />
            <Route path="/dashboard" element={<RequireRole roles={['trekker']}><Dashboard /></RequireRole>} />
            <Route path="/trips" element={<RequireRole roles={['trekker']}><Trips /></RequireRole>} />
            <Route path="/profile" element={<RequireRole roles={['trekker']}><Profile /></RequireRole>} />
            <Route path="/guide" element={<RequireRole roles={['guide']}><GuideHome /></RequireRole>} />
            <Route path="/guide/batches/:id" element={<RequireRole roles={['guide']}><GuideBatch /></RequireRole>} />
            <Route path="/rescue" element={<RequireRole roles={['rescuer']}><RescueHome /></RequireRole>} />
            <Route path="/control" element={<RequireRole roles={['admin', 'rescuer']}><ControlRoom /></RequireRole>} />
            <Route path="/incidents" element={<RequireRole roles={['admin']}><IncidentBoard /></RequireRole>} />
            <Route path="/incidents/:id" element={<RequireRole roles={['admin', 'rescuer']}><IncidentPage /></RequireRole>} />
            <Route path="/analytics" element={<RequireRole roles={['admin']}><Analytics /></RequireRole>} />
            <Route path="/lab" element={<RequireRole roles={['admin']}><Lab /></RequireRole>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AnimatePresence>
      </Suspense>
      {!bare && !fullBleed && <Footer />}
    </>
  )
}
