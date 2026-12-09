import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { AlertTriangle, ShieldAlert } from 'lucide-react'
import Button from './Button'

const ConfirmContext = createContext(null)

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null)

  const confirm = useCallback((options) => {
    const normalized = typeof options === 'string' ? { title: '请确认操作', description: options } : options
    return new Promise((resolve) => {
      setDialog({
        title: normalized.title || '请确认操作',
        description: normalized.description || '',
        confirmText: normalized.confirmText || '确认执行',
        cancelText: normalized.cancelText || '取消',
        variant: normalized.variant || 'danger',
        badge: normalized.badge || '',
        resolve,
      })
    })
  }, [])

  const close = useCallback((result) => {
    setDialog((prev) => {
      if (prev?.resolve) prev.resolve(result)
      return null
    })
  }, [])

  useEffect(() => {
    if (!dialog) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') close(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dialog, close])

  const isDanger = dialog?.variant === 'danger'
  const Icon = isDanger ? ShieldAlert : AlertTriangle

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 px-4 backdrop-blur-sm"
          onClick={() => close(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sp-confirm-title"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-panel-border bg-surface p-6 shadow-pop animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={[
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                  isDanger
                    ? 'border-rose-500/30 bg-rose-500/15 text-rose-500 dark:text-rose-400'
                    : 'border-amber-500/30 bg-amber-500/15 text-amber-500 dark:text-amber-400',
                ].join(' ')}
              >
                <Icon size={19} strokeWidth={2} aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="sp-confirm-title" className="text-base font-bold tracking-tight text-ink">
                  {dialog.title}
                </h3>
                {dialog.badge ? (
                  <div className="mt-2 inline-flex max-w-full items-center truncate rounded-lg border border-panel-border bg-surface-2 px-2.5 py-1 font-mono text-xs text-ink-secondary">
                    {dialog.badge}
                  </div>
                ) : null}
                {dialog.description ? (
                  <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-ink-muted">
                    {dialog.description}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <Button variant="secondary" size="sm" onClick={() => close(false)}>
                {dialog.cancelText}
              </Button>
              <Button variant={dialog.variant} size="sm" onClick={() => close(true)}>
                {dialog.confirmText}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext)
  if (!ctx) {
    return async (opts) => {
      const msg = typeof opts === 'string' ? opts : `${opts.title || ''}\n\n${opts.description || ''}`.trim()
      return window.confirm(msg)
    }
  }
  return ctx
}
