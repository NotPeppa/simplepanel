import { useEffect, useState } from 'react'

import AuthGate from './components/AuthGate'
import { ConfirmProvider } from './components/ui/ConfirmDialog'
import { ToastProvider } from './components/ui/Toast'
import Layout from './layouts/Layout'
import AccountsPage from './pages/accounts/AccountsPage'
import CreatePage from './pages/create/CreatePage'
import InstancesPage from './pages/instances/InstancesPage'
import JobsPage from './pages/jobs/JobsPage'
import NetworkPage from './pages/network/NetworkPage'

const MENU_KEYS = ['instances', 'create', 'network', 'jobs', 'accounts']
const DEFAULT_MENU = 'instances'

export default function App() {
  const [current, setCurrent] = useState(DEFAULT_MENU)
  const [authed, setAuthed] = useState(() => Boolean(localStorage.getItem('sp_api_key')))
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('sp_theme')
    return saved === 'light' ? 'light' : 'dark'
  })

  useEffect(() => {
    const saved = localStorage.getItem('sp_current_menu')
    if (saved && MENU_KEYS.includes(saved)) {
      setCurrent(saved)
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
    localStorage.setItem('sp_theme', theme)
  }, [theme])

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }

  const handleChange = (next) => {
    if (!MENU_KEYS.includes(next)) return
    setCurrent(next)
    localStorage.setItem('sp_current_menu', next)
  }

  const handleLogout = () => {
    localStorage.removeItem('sp_api_key')
    setAuthed(false)
  }

  return (
    <ToastProvider>
      <ConfirmProvider>
        {!authed ? (
          <AuthGate onOk={() => setAuthed(true)} theme={theme} onToggleTheme={toggleTheme} />
        ) : (
          <Layout
            current={current}
            onChange={handleChange}
            onLogout={handleLogout}
            theme={theme}
            onToggleTheme={toggleTheme}
          >
            {current === 'instances' && <InstancesPage onNavigate={handleChange} />}
            {current === 'create' && <CreatePage onNavigate={handleChange} />}
            {current === 'network' && <NetworkPage onNavigate={handleChange} />}
            {current === 'jobs' && <JobsPage onNavigate={handleChange} />}
            {current === 'accounts' && <AccountsPage onNavigate={handleChange} />}
          </Layout>
        )}
      </ConfirmProvider>
    </ToastProvider>
  )
}
