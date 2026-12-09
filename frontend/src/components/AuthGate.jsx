import { useState } from 'react'
import { AlertCircle, Cloud, Eye, EyeOff, KeyRound, Lock, LogIn, Moon, Server, Shield, Sun } from 'lucide-react'
import { API_DISPLAY_ENDPOINT, getAccounts } from '../api'
import BrandLogo, { BrandWordmark } from './BrandLogo'
import Button from './ui/Button'
import { Input } from './ui/Field'

const FEATURES = [
  { icon: Server, title: '多云计算实例统一纳管', desc: 'AWS EC2、Lightsail 与 DigitalOcean Droplet 集中编排与生命周期控制' },
  { icon: Shield, title: '实时入站安全组与防火墙', desc: '可视化审计公网暴露规则，秒级下发 CIDR 端口访问策略' },
  { icon: Cloud, title: '进程内异步同步与审计', desc: '本地高速缓存结合后台对账任务，全链路记录关键变更轨迹' },
]

export default function AuthGate({ onOk, theme = 'dark', onToggleTheme }) {
  const [value, setValue] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')

  const apiEndpoint = API_DISPLAY_ENDPOINT

  const submit = async (e) => {
    e.preventDefault()
    const key = value.trim()
    if (!key) {
      setError('请输入 API Key')
      return
    }
    setChecking(true)
    setError('')
    try {
      // 用真实接口验证 Key 是否有效（标记验证中，避免 403 拦截器刷新页面）
      window.__SP_AUTH_VERIFYING = true
      localStorage.setItem('sp_api_key', key)
      await getAccounts()
      onOk()
    } catch (err) {
      localStorage.removeItem('sp_api_key')
      const status = err?.response?.status
      setError(status === 403 ? 'API Key 无效，请核对后端 SECRET_KEY 配置' : `验证失败：${err?.response?.data?.detail || err.message || '网络错误'}`)
    } finally {
      window.__SP_AUTH_VERIFYING = false
      setChecking(false)
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col justify-between px-4 py-6 sm:px-6">
      {/* Top utility bar */}
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <div className="inline-flex items-center gap-2 rounded-full border border-panel-border bg-surface/80 px-3 py-1.5 text-xs text-ink-muted shadow-card backdrop-blur-sm">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
          <span className="font-medium text-ink-secondary">API Gateway</span>
          <span className="font-mono text-[11px] text-ink-faint">{apiEndpoint}</span>
        </div>

        {onToggleTheme ? (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? '切换为浅色主题' : '切换为深色主题'}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-panel-border bg-surface/80 px-3 text-xs font-medium text-ink-secondary shadow-card transition-colors hover:border-panel-border-strong hover:bg-surface-2 hover:text-ink"
          >
            {theme === 'dark' ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />}
            <span>{theme === 'dark' ? '浅色模式' : '深色模式'}</span>
          </button>
        ) : null}
      </div>

      {/* Main split portal card */}
      <div className="mx-auto my-8 w-full max-w-4xl animate-fade-up">
        <div className="grid overflow-hidden rounded-3xl border border-panel-border bg-surface/95 shadow-pop backdrop-blur-md lg:grid-cols-12">
          {/* Left architectural overview */}
          <div className="relative flex flex-col justify-between border-b border-panel-border bg-surface-2/65 p-7 sm:p-9 lg:col-span-7 lg:border-b-0 lg:border-r">
            <div>
              <div className="flex items-center gap-3.5">
                <BrandLogo size={46} pulse />
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl leading-tight">
                      <BrandWordmark />
                    </h1>
                    <span className="rounded-md border border-brand-500/30 bg-brand-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-600 dark:text-brand-300">
                      CONTROL PLANE
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">轻量级多云资源编排与运维工作台</p>
                </div>
              </div>

              <div className="mt-8 space-y-4">
                {FEATURES.map((item) => {
                  const Icon = item.icon
                  return (
                    <div
                      key={item.title}
                      className="flex items-start gap-3.5 rounded-2xl border border-panel-border/70 bg-surface/70 p-3.5 transition-colors hover:border-panel-border-strong"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-500/25 bg-brand-500/10 text-brand-600 dark:text-brand-400">
                        <Icon size={17} strokeWidth={1.9} aria-hidden />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-ink">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{item.desc}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-2 pt-2 text-[11px] text-ink-faint">
              <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                AWS EC2 · Lightsail
              </span>
              <span className="rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 font-semibold text-sky-700 dark:text-sky-300">
                DigitalOcean Droplet
              </span>
              <span className="ml-auto font-mono">x-api-key auth</span>
            </div>
          </div>

          {/* Right authentication form */}
          <div className="flex flex-col justify-center p-7 sm:p-9 lg:col-span-5">
            <div className="mb-6">
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-panel-border bg-surface-2 text-brand-600 dark:text-brand-400">
                <Lock size={18} strokeWidth={1.9} aria-hidden />
              </div>
              <h2 className="text-xl font-extrabold tracking-tight text-ink">访问认证</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                请输入面板后端配置的访问密钥（请求头 <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[11px] text-ink-secondary">x-api-key</code>）以解锁控制台。
              </p>
            </div>

            <form onSubmit={submit} className="space-y-4">
              <label className="block text-sm">
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                  <KeyRound size={13} className="text-ink-muted" aria-hidden />
                  访问密钥 (API Key)
                </span>
                <div className="relative">
                  <Input
                    type={showKey ? 'text' : 'password'}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="输入 SECRET_KEY..."
                    autoFocus
                    autoComplete="current-password"
                    className="pr-10 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-ink-faint transition-colors hover:bg-surface-3 hover:text-ink"
                  >
                    {showKey ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
                  </button>
                </div>
              </label>

              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden />
                  <span className="leading-relaxed">{error}</span>
                </div>
              ) : null}

              <Button type="submit" size="lg" loading={checking} disabled={checking} className="w-full shadow-glow">
                <LogIn size={15} aria-hidden />
                验证并进入控制台
              </Button>
            </form>

            <p className="mt-6 text-[11px] leading-relaxed text-ink-faint">
              密钥仅保存在当前浏览器 <code className="font-mono">localStorage</code> 中，退出登录或收到 403 响应时将自动清除。
            </p>
          </div>
        </div>
      </div>

      <div className="mx-auto text-center text-[11px] text-ink-faint">
        SimplePanel Infrastructure Console · AWS &amp; DigitalOcean
      </div>
    </div>
  )
}
