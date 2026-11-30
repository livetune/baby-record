import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import History from './pages/History'
import Stats from './pages/Stats'
import Settings from './pages/Settings'

const TABS = [
  { to: '/', icon: '🏠', label: '首页' },
  { to: '/history', icon: '📅', label: '记录' },
  { to: '/stats', icon: '📊', label: '统计' },
  { to: '/settings', icon: '⚙️', label: '设置' },
]

export default function App() {
  return (
    <div className="app">
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/history" element={<History />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end className={({ isActive }) => `tab${isActive ? ' active' : ''}`}>
            <span className="tab-icon">{t.icon}</span>
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
