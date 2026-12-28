import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import Landing from '../pages/Landing'
import ProtectedRoute from './ProtectedRoute'
import NotFound from '../pages/NotFound'

const SignIn = lazy(() => import('../pages/SignIn'))
const SignUp = lazy(() => import('../pages/SignUp'))
const Scan = lazy(() => import('../pages/Scan'))
const History = lazy(() => import('../pages/History'))
const HistoryDetail = lazy(() => import('../pages/HistoryDetail'))
const Dashboard = lazy(() => import('../pages/Dashboard'))
const Information = lazy(() => import('../pages/Information'))

export default function AppRoutes() {
  return (
    <Suspense fallback={<p role="status" className="grid min-h-dvh place-items-center text-(--gray)">Loading…</p>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/privacy" element={<Information privacy />} />
        <Route path="/terms" element={<Information />} />
        <Route path="/signup" element={<ProtectedRoute authPage><SignUp /></ProtectedRoute>} />
        <Route path="/signin" element={<ProtectedRoute authPage><SignIn /></ProtectedRoute>} />
        <Route path="/scan" element={<ProtectedRoute allowGuest><Scan /></ProtectedRoute>} />
        <Route path="/history" element={<ProtectedRoute><History /></ProtectedRoute>} />
        <Route path="/history/:id" element={<ProtectedRoute><HistoryDetail /></ProtectedRoute>} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
