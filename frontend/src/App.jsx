import { useEffect, useState } from 'react'

import AccountsPage from './pages/accounts/AccountsPage'
import CreatePage from './pages/create/CreatePage'
import InstancesPage from './pages/instances/InstancesPage'
import JobsPage from './pages/jobs/JobsPage'
import Layout from './layouts/Layout'
import NetworkPage from './pages/network/NetworkPage'

const MENU_KEYS = ['instances', 'create', 'network', 'jobs', 'accounts']
const DEFAULT_MENU = 'instances'

export default function App() {
  const [current, setCurrent] = useState(DEFAULT_MENU)

  useEffect(() => {
    const saved = localStorage.getItem('sp_current_menu')
    if (saved && MENU_KEYS.includes(saved)) {
      setCurrent(saved)
    }
  }, [])

  const handleChange = (next) => {
    setCurrent(next)
    localStorage.setItem('sp_current_menu', next)
  }

  return (
    <Layout current={current} onChange={handleChange}>
      {current === 'instances' && <InstancesPage />}
      {current === 'create' && <CreatePage />}
      {current === 'network' && <NetworkPage />}
      {current === 'jobs' && <JobsPage />}
      {current === 'accounts' && <AccountsPage />}
    </Layout>
  )
}
