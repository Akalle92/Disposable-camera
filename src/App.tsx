import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { configured } from './lib/supabase'
import Camera from './pages/Camera'
const Gallery = lazy(() => import('./pages/Gallery'))
const QrCards = lazy(() => import('./pages/QrCards'))

export default function App() {
  if (!configured)
    return (
      <main className="centered">
        <div className="card">
          <h1>Almost ready</h1>
          <p className="muted">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect the camera to Supabase.</p>
        </div>
      </main>
    )
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Camera />} />
        <Route path="/gallery" element={<Gallery />} />
        <Route path="/qr" element={<QrCards />} />
        <Route path="*" element={<Camera />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
