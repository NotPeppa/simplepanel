import { KeyRound, ListChecks, PlusCircle, Server, Shield, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import Button from '../components/ui/Button'
import { Input } from '../components/ui/Field'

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
    <div className="min-h-dvh bg-slate-950 text-slate-50">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-3 py-3 md:flex-row md:gap-5 md:px-4 md:py-4">
        <aside className="w-full shrink-0 rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4 shadow-panel md:sticky md:top-4 md:h-[calc(100dvh-2rem)] md:w-64 md:overflow-y-auto lg:w-72">
          <div className="mb-5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/15 text-xs font-bold text-violet-200">
                SP
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-zinc-50">SimplePanel</h1>
                <p className="text-[11px] text-zinc-500">AWS / DigitalOcean</p>
              </div>
            </div>
          </div>

          <nav className="flex flex-col gap-1.5" aria-label="主导航">
            {menus.map((m) => {
              const Icon = m.icon
              const active = current === m.key
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => onChange(m.key)}
                  aria-current={active ? 'page' : undefined}
                  className={[
                    'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm font-medium transition-all duration-200',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/50',
                    active
                      ? 'border-violet-500/40 bg-violet-500/15 text-violet-100 shadow-sm'
                      : 'border-transparent bg-transparent text-zinc-300 hover:border-zinc-800 hover:bg-zinc-900 hover:text-zinc-100',
                  ].join(' ')}
                >
                  <Icon size={16} className={active ? 'text-violet-300' : 'text-zinc-500'} aria-hidden />
                  <span>{m.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-zinc-300">
              <KeyRound size={14} aria-hidden />
              <span>API Key</span>
            </div>
            <Input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="输入 x-api-key"
              aria-label="API Key"
              className="text-xs"
            />
            <Button onClick={onSaveApiKey} variant="outline" size="sm" className="mt-2 w-full">
              保存 API Key
            </Button>
            {saved ? <p className="mt-2 text-[11px] text-emerald-400">已保存到本地</p> : null}
          </div>
        </aside>

        <main className="min-h-[70vh] min-w-0 flex-1 rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4 shadow-panel md:min-h-[calc(100dvh-2rem)] md:p-5 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  )
}
