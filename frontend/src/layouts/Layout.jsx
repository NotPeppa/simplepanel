import {
  ChevronRight,
  ListChecks,
  LogOut,
  Moon,
  Plus,
  PlusCircle,
  Server,
  Shield,
  Sun,
  Users,
} from 'lucide-react'
import { API_DISPLAY_ENDPOINT } from '../api'
import BrandLogo, { BrandWordmark } from '../components/BrandLogo'
import Button from '../components/ui/Button'

const NAV_GROUPS = [
  {
    title: '基础设施',
    items: [
      { key: 'instances', label: '资源管理', sub: '云主机列表与状态同步', icon: Server },
      { key: 'create', label: '创建实例', sub: '部署 EC2 / Lightsail / Droplet', icon: PlusCircle },
      { key: 'network', label: '网络安全', sub: '安全组与防火墙入站策略', icon: Shield },
    ],
  },
  {
    title: '运维与凭证',
    items: [
      { key: 'jobs', label: '任务中心', sub: '异步作业与操作审计日志', icon: ListChecks },
      { key: 'accounts', label: '账号管理', sub: '云厂商凭证与 SSH 密钥对', icon: Users },
    ],
  },
]

const ALL_MENUS = NAV_GROUPS.flatMap((g) => g.items)

function NavButton({ menu, active, onChange }) {
  const Icon = menu.icon
  return (
    <button
      type="button"
      onClick={() => onChange(menu.key)}
      aria-current={active ? 'page' : undefined}
      className={[
        'group relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50',
        active
          ? 'border border-brand-500/25 bg-brand-500/15 text-ink shadow-card'
          : 'border border-transparent text-ink-muted hover:bg-surface-2 hover:text-ink',
      ].join(' ')}
    >
      <span
        aria-hidden
        className={[
          'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full transition-all duration-150',
          active ? 'bg-brand-500 opacity-100' : 'opacity-0',
        ].join(' ')}
      />
      <div
        className={[
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
          active
            ? 'border-brand-500/30 bg-brand-500/15 text-brand-600 dark:text-brand-300'
            : 'border-panel-border/70 bg-surface-2/70 text-ink-muted group-hover:border-panel-border-strong group-hover:text-ink',
        ].join(' ')}
      >
        <Icon size={16} strokeWidth={1.9} aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <div className={`truncate text-[13px] font-semibold leading-tight ${active ? 'text-ink' : ''}`}>
          {menu.label}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-ink-faint">{menu.sub}</div>
      </div>
    </button>
  )
}

export default function Layout({ current, onChange, onLogout, theme = 'dark', onToggleTheme, children }) {
  const activeMenu = ALL_MENUS.find((m) => m.key === current) || ALL_MENUS[0]
  const apiEndpoint = API_DISPLAY_ENDPOINT

  return (
    <div className="min-h-dvh">
      <div className="flex w-full flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-dvh w-[272px] shrink-0 flex-col border-r border-panel-border bg-surface/85 px-4 py-5 backdrop-blur-md lg:flex">
          <div className="flex items-center gap-3 px-1.5">
            <BrandLogo size={40} pulse />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-[16px] leading-tight">
                  <BrandWordmark />
                </h1>
                <span className="rounded border border-brand-500/30 bg-brand-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-600 dark:text-brand-300">
                  v0.1.0
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">AWS · DigitalOcean 控制台</p>
            </div>
          </div>

          <nav className="mt-7 flex-1 space-y-5 overflow-y-auto pr-0.5" aria-label="主导航">
            {NAV_GROUPS.map((group) => (
              <div key={group.title}>
                <div className="mb-2 px-2.5 text-[10px] font-bold uppercase tracking-widest text-ink-faint">
                  {group.title}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <NavButton key={item.key} menu={item} active={current === item.key} onChange={onChange} />
                  ))}
                </div>
              </div>
            ))}
          </nav>

          {/* Sidebar Footer */}
          <div className="mt-4 space-y-2.5 border-t border-panel-border pt-4">
            <div className="rounded-xl border border-panel-border bg-surface-2/70 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                  API 已连接
                </span>
                <span className="font-mono text-[10px] text-ink-faint">x-api-key</span>
              </div>
              <div className="mt-1 truncate font-mono text-[10px] text-ink-faint" title={apiEndpoint}>
                {apiEndpoint}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {onToggleTheme ? (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
                  className="flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-panel-border bg-surface-2/80 px-3 text-xs font-semibold text-ink-secondary transition-colors hover:border-panel-border-strong hover:bg-surface-3 hover:text-ink"
                >
                  {theme === 'dark' ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />}
                  <span>{theme === 'dark' ? '浅色' : '深色'}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onLogout}
                className="flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-panel-border bg-surface-2/80 px-3 text-xs font-semibold text-ink-muted transition-colors hover:border-rose-500/35 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300"
              >
                <LogOut size={14} aria-hidden />
                <span>退出</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 border-b border-panel-border bg-surface/90 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2.5 px-4 pb-2.5 pt-3">
            <BrandLogo size={32} />
            <div className="min-w-0">
              <span className="block truncate text-sm">
                <BrandWordmark />
              </span>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              {onToggleTheme ? (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label="切换主题"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-panel-border bg-surface-2 text-ink-secondary hover:text-ink"
                >
                  {theme === 'dark' ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />}
                </button>
              ) : null}
              <button
                type="button"
                onClick={onLogout}
                className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-panel-border bg-surface-2 px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-rose-500/35 hover:text-rose-500"
              >
                <LogOut size={13} aria-hidden />
                退出
              </button>
            </div>
          </div>
          <nav className="flex gap-1.5 overflow-x-auto px-3 pb-2.5" aria-label="主导航">
            {ALL_MENUS.map((m) => {
              const Icon = m.icon
              const active = current === m.key
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => onChange(m.key)}
                  aria-current={active ? 'page' : undefined}
                  className={[
                    'flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors',
                    active
                      ? 'border-brand-500/35 bg-brand-500/15 text-brand-700 dark:text-brand-300'
                      : 'border-transparent text-ink-muted hover:bg-surface-2 hover:text-ink',
                  ].join(' ')}
                >
                  <Icon size={14} aria-hidden />
                  {m.label}
                </button>
              )
            })}
          </nav>
        </header>

        {/* Main Content Area */}
        <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
          {/* Desktop Top Context Bar */}
          <div className="sticky top-0 z-20 hidden h-14 items-center justify-between border-b border-panel-border/80 bg-canvas/80 px-6 backdrop-blur-md lg:flex xl:px-8">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span className="font-semibold text-ink-faint">控制台</span>
              <ChevronRight size={13} className="text-ink-faint" aria-hidden />
              <span className="font-semibold text-ink">{activeMenu.label}</span>
              <span className="hidden text-ink-faint sm:inline">· {activeMenu.sub}</span>
            </div>

            <div className="flex items-center gap-2.5">
              {current !== 'create' ? (
                <Button size="xs" variant="primary" onClick={() => onChange('create')}>
                  <Plus size={13} aria-hidden />
                  新建实例
                </Button>
              ) : (
                <Button size="xs" variant="secondary" onClick={() => onChange('instances')}>
                  <Server size={13} aria-hidden />
                  查看资源列表
                </Button>
              )}
            </div>
          </div>

          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 md:px-6 md:py-6 xl:px-8 xl:py-7">
            <div key={current} className="animate-fade-up">
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
