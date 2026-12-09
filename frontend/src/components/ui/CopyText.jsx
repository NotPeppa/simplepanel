import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

export default function CopyText({
  value,
  display,
  placeholder = '-',
  mono = true,
  className = '',
  textClassName = '',
}) {
  const [copied, setCopied] = useState(false)

  if (!value || value === '-') {
    return <span className={`text-ink-faint ${mono ? 'font-mono' : ''} ${className}`}>{placeholder}</span>
  }

  const handleCopy = async (e) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(String(value))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // ignore clipboard restriction
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`点击复制: ${value}`}
      className={[
        'group/copy inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 -mx-1.5 text-left transition-colors',
        'hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
        mono ? 'font-mono' : '',
        className,
      ].join(' ')}
    >
      <span className={`truncate ${textClassName}`}>{display || value}</span>
      {copied ? (
        <Check size={12} className="shrink-0 text-emerald-500 dark:text-emerald-400" aria-hidden />
      ) : (
        <Copy
          size={11}
          className="shrink-0 text-ink-faint opacity-0 transition-opacity group-hover/copy:opacity-100"
          aria-hidden
        />
      )}
    </button>
  )
}
