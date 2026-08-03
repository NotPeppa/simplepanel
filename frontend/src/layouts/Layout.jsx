import { KeyRound, ListChecks, PlusCircle, Server, Shield, Users } from 'lucide-react'
import { useEffect, useState } from 'react'

const menus = [
  { key: 'instances', label: '资源管理', icon: Server },
  { key: 'create', label: '创建实例', icon: PlusCircle },
  { key: 'network', label: '安全组', icon: Shield },
  { key: 'jobs', label: '任务中心', icon: ListChecks },
  { key: 'accounts', label: '账号管理', icon: Users },
]

export default function Layout({ current, onChange, children }) {
  const [apiKey, setApiKey] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setApiKey(localStorage.getItem('sp_api_key') || '')
  }, [])

  const onSaveApiKey = () => {
    localStorage.setItem('sp_api_key', apiKey.trim())
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1200)
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-4 py-4 md:flex-row">
        <aside className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 shadow-sm md:w-72">
          <div className="mb-6">
            <h1 className="text-xl font-bold tracking-tight text-violet-300">SimplePanel</h1>
            <p className="mt-1 text-xs text-zinc-400">AWS / DigitalOcean 控制台</p>
          </div>
          <nav className="flex flex-col gap-2">
            {menus.map((m) => {
              const Icon = m.icon
              const active = current === m.key
              return (
                <button
                  key={m.key}
                  onClick={() => onChange(m.key)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-all hover:opacity-80 ${
                    active
                      ? 'border-violet-500/50 bg-violet-500/15 text-violet-200 shadow-md'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-200'
                  }`}
                >
                  <Icon size={16} />
                  <span>{m.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-3">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-zinc-300">
              <KeyRound size={14} />
              <span>API Key</span>
            </div>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="输入 x-api-key"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs text-zinc-100 outline-none ring-violet-500/50 placeholder:text-zinc-500 focus:ring"
            />
            <button
              onClick={onSaveApiKey}
              className="mt-2 w-full rounded-lg border border-violet-500/40 bg-violet-500/20 px-2 py-2 text-xs text-violet-200 transition hover:opacity-90"
            >
              保存 API Key
            </button>
            {saved && <p className="mt-2 text-[11px] text-emerald-400">已保存到本地</p>}
          </div>
        </aside>

        <main className="min-h-[80vh] flex-1 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 shadow-sm md:p-6">
          {children}
        </main>
      </div>
    </div>
  )
}
