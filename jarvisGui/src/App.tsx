import { Routes, Route } from 'react-router-dom'
import JarvisCrypto from './JarvisCrypto'
import LumiHome from './LumiHome'

function App() {
  return (
    <Routes>
      <Route path="/" element={<JarvisCrypto />} />
      <Route path="/lumi" element={<LumiHome />} />
    </Routes>
  )
}

export default App
