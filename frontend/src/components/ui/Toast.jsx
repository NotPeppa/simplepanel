import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'

const ToastContext = createContext(null)

const TONE_MAP = {
  success: {
    icon: CheckCircle2,
    iconCls: 'text-emerald-500 dark:text-emerald-400',
    barCls: 'bg-emerald-500',
    borderCls: 'border-emerald-500/30',
  },
  error: {
    icon: XCircle,
    iconCls: 'text-rose-500 dark:text-rose-400',
    barCls: 'bg-rose-500',
    borderCls: 'border-rose-500/35',
  },
  warning: {
    icon: AlertTriangle,
    iconCls: 'text-amber-500 dark:text-amber-400',
    barCls: 'bg-amber-500',
    borderCls: 'border-amber-500/35',
  },
  info: {
    icon: Info,
    iconCls: 'text-brand-500 dark:text-brand-400',
    barCls: 'bg-brand-500',
    borderCls: 'border-brand-500/30',
  },
}

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const seqRef = useRef(1)

  const dismiss = useCallback((id) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const push = useCallback(
    (tone, title, description = '', duration = 4500) => {
      const id = seqRef.current++
      setItems((prev) => [...prev.slice(-4), { id, tone, title, description }])
      if (duration > 0) {
        window.setTimeout(() => {
          dismiss(id)
        }, duration)
      }
      return id
    },
    [dismiss],
  )

  const api = useMemo(
    () => ({
      success: (title, description, duration = 3800) => push('success', title, description, duration),
      error: (title, description, duration = 6500) => push('error', title, description, duration),
      warning: (title, description, duration = 5500) => push('warning', title, description, duration),
      info: (title, description, duration = 4000) => push('info', title, description, duration),
      dismiss,
    }),
    [push, dismiss],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5"
      >
        {items.map((item) => {
          const conf = TONE_MAP[item.tone] || TONE_MAP.info
          const Icon = conf.icon
          return (
            <div
              key={item.id}
              role="status"
              className={`pointer-events-auto relative overflow-hidden rounded-xl border bg-surface/95 p-3.5 shadow-pop backdrop-blur-md animate-slide-in ${conf.borderCls}`}
            >
              <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${conf.barCls}`} />
              <div className="flex items-start gap-2.5 pl-1.5">
                <Icon size={17} className={`mt-0.5 shrink-0 ${conf.iconCls}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold leading-snug text-ink">{item.title}</p>
                  {item.description ? (
                    <p className="mt-1 whitespace-pre-line break-words text-xs leading-relaxed text-ink-muted">
                      {item.description}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="关闭通知"
                  className="shrink-0 cursor-pointer rounded-md p-1 text-ink-faint transition-colors hover:bg-surface-3 hover:text-ink"
                >
                  <X size={14} aria-hidden />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    return {
      success: (t, d) => window.alert(d ? `${t}\n${d}` : t),
      error: (t, d) => window.alert(d ? `${t}\n${d}` : t),
      warning: (t, d) => window.alert(d ? `${t}\n${d}` : t),
      info: (t, d) => window.alert(d ? `${t}\n${d}` : t),
    }
  }
  return ctx
}
