import { Navigate, Routes, Route } from 'react-router-dom'
import { SiteShell } from './components/SiteShell'
import { HomeLibrary } from './pages/HomeLibrary'
import { EssayDetail } from './pages/EssayDetail'
import { LavaLampV2 } from './pages/LavaLampV2'
import { LavaLampV3 } from './pages/LavaLampV3'
import { LavaLampV4 } from './pages/LavaLampV4'
import { BillionNames } from './pages/BillionNames'
import { NotFound } from './pages/NotFound'

export default function App() {
  return (
    <Routes>
      <Route path="/essay/billion-names" element={<BillionNames />} />
      <Route path="/essay/lava-lamp" element={<LavaLampV4 />} />
      <Route path="/lava-lamp" element={<Navigate to="/essay/lava-lamp" replace />} />
      <Route path="/lava-lamp-v4" element={<Navigate to="/essay/lava-lamp" replace />} />
      <Route path="/essay/lava-lamp-v4" element={<Navigate to="/essay/lava-lamp" replace />} />
      <Route path="/lava-lamp-v2" element={<LavaLampV2 />} />
      <Route path="/essay/lava-lamp-v2" element={<Navigate to="/lava-lamp-v2" replace />} />
      <Route path="/lava-lamp-v3" element={<LavaLampV3 />} />
      <Route path="/essay/lava-lamp-v3" element={<Navigate to="/lava-lamp-v3" replace />} />
      <Route
        path="*"
        element={
          <SiteShell>
            <Routes>
              <Route path="/" element={<HomeLibrary />} />
              <Route path="/essay/:slug" element={<EssayDetail />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </SiteShell>
        }
      />
    </Routes>
  )
}
