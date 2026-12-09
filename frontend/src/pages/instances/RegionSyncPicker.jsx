import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, MapPin, RefreshCw, Search, X } from 'lucide-react'
import Button from '../../components/ui/Button'
import { AWS_REGION_LABELS, LIGHTSAIL_SUPPORTED_REGIONS } from '../../lib/regions'

const COMMON_APAC_REGIONS = ['ap-east-1', 'ap-northeast-1', 'ap-southeast-1', 'ap-northeast-2']

export default function RegionSyncPicker({
  accountName,
  resourceType = 'all',
  selectedRegions = [],
  activeRegionCounts = {},
  disabled = false,
  onChange,
  onSyncNow,
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [open])

  const candidateRegions = useMemo(() => {
    const allowedCodes =
      resourceType === 'lightsail'
        ? [...LIGHTSAIL_SUPPORTED_REGIONS]
        : Array.from(new Set([...Object.keys(AWS_REGION_LABELS), ...Object.keys(activeRegionCounts)]))

    return allowedCodes
      .map((code) => ({
        code,
        label: AWS_REGION_LABELS[code] || code,
        count: activeRegionCounts[code] || 0,
      }))
      .sort((a, b) => {
        if (a.count > 0 && b.count === 0) return -1
        if (a.count === 0 && b.count > 0) return 1
        if (b.count !== a.count) return b.count - a.count
        return a.code.localeCompare(b.code)
      })
  }, [resourceType, activeRegionCounts])

  const allowedSet = useMemo(() => new Set(candidateRegions.map((r) => r.code)), [candidateRegions])

  const activeRegionCodes = useMemo(
    () => Object.keys(activeRegionCounts).filter((code) => activeRegionCounts[code] > 0 && allowedSet.has(code)),
    [activeRegionCounts, allowedSet],
  )

  const apacPresetCodes = useMemo(
    () => COMMON_APAC_REGIONS.filter((code) => allowedSet.has(code)),
    [allowedSet],
  )

  const filteredRegions = useMemo(() => {
    const kw = query.trim().toLowerCase()
    if (!kw) return candidateRegions
    return candidateRegions.filter((r) => `${r.label} ${r.code}`.toLowerCase().includes(kw))
  }, [candidateRegions, query])

  const toggleRegion = (code) => {
    if (selectedRegions.includes(code)) {
      onChange(selectedRegions.filter((item) => item !== code))
    } else {
      onChange([...selectedRegions, code])
    }
  }

  const selectSingleAndClose = (code, e) => {
    e.stopPropagation()
    onChange([code])
  }

  const triggerText = useMemo(() => {
    if (!selectedRegions.length) return '全部区域'
    if (selectedRegions.length === 1) {
      const code = selectedRegions[0]
      const cn = AWS_REGION_LABELS[code]
      return cn ? `${cn} · ${code}` : code
    }
    return `已选 ${selectedRegions.length} 个区域`
  }, [selectedRegions])

  const hasSelection = selectedRegions.length > 0

  return (
    <div ref={rootRef} className="relative">
      <div className="inline-flex items-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={`${accountName} 同步区域选择`}
          title={hasSelection ? `已指定区域：${selectedRegions.join(', ')}` : '当前同步全部可用区域，点击可指定区域'}
          className={[
            'inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 border px-2.5 py-1 text-xs font-semibold transition-all',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/45 disabled:cursor-not-allowed disabled:opacity-50',
            hasSelection
              ? 'rounded-l-lg border-brand-500/40 bg-brand-500/15 text-brand-700 dark:text-brand-300'
              : 'rounded-lg border-panel-border bg-surface-2/80 text-ink-secondary hover:border-panel-border-strong hover:text-ink',
          ].join(' ')}
        >
          <MapPin size={12} className={hasSelection ? 'text-brand-500' : 'text-ink-muted'} aria-hidden />
          <span className="max-w-[148px] truncate">{triggerText}</span>
          <ChevronDown size={12} className={`text-ink-faint transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>

        {hasSelection ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange([])}
            title="重置为全部区域"
            aria-label="重置为全部区域"
            className="inline-flex min-h-[34px] cursor-pointer items-center justify-center rounded-r-lg border border-l-0 border-brand-500/40 bg-brand-500/10 px-1.5 text-brand-700 transition-colors hover:bg-brand-500/25 disabled:cursor-not-allowed disabled:opacity-50 dark:text-brand-300"
          >
            <X size={12} aria-hidden />
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl border border-panel-border bg-surface p-3 shadow-pop animate-scale-in"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Search input */}
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索区域名称或代码 (如 东京 / ap-east-1)"
              autoFocus
              className="h-8 w-full rounded-lg border border-panel-border bg-surface-2 pl-8 pr-7 text-xs text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-brand-500 focus:bg-surface"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-ink-faint hover:text-ink"
              >
                <X size={12} aria-hidden />
              </button>
            ) : null}
          </div>

          {/* Quick presets */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChange([])}
              className={[
                'cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors',
                !hasSelection
                  ? 'border-brand-500/40 bg-brand-500/15 text-brand-700 dark:text-brand-300'
                  : 'border-panel-border bg-surface-2 text-ink-muted hover:text-ink',
              ].join(' ')}
            >
              全部区域
            </button>

            {activeRegionCodes.length > 0 ? (
              <button
                type="button"
                onClick={() => onChange(activeRegionCodes)}
                className="cursor-pointer rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
              >
                已有实例区域 ({activeRegionCodes.length})
              </button>
            ) : null}

            {apacPresetCodes.length > 0 ? (
              <button
                type="button"
                onClick={() => onChange(apacPresetCodes)}
                className="cursor-pointer rounded-md border border-panel-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:text-ink"
              >
                亚太常用
              </button>
            ) : null}
          </div>

          {/* Region list */}
          <div className="mt-2.5 max-h-60 space-y-0.5 overflow-y-auto pr-0.5">
            {filteredRegions.length === 0 ? (
              <div className="py-6 text-center text-xs text-ink-faint">无匹配的 AWS 区域</div>
            ) : (
              filteredRegions.map((item) => {
                const checked = selectedRegions.includes(item.code)
                return (
                  <div
                    key={item.code}
                    onClick={() => toggleRegion(item.code)}
                    role="option"
                    aria-selected={checked}
                    className={[
                      'group flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors',
                      checked
                        ? 'bg-brand-500/15 text-ink'
                        : 'text-ink-secondary hover:bg-surface-2 hover:text-ink',
                    ].join(' ')}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={[
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                          checked
                            ? 'border-brand-500 bg-brand-500 text-white'
                            : 'border-panel-border-strong bg-surface-2',
                        ].join(' ')}
                      >
                        {checked ? <Check size={11} strokeWidth={2.6} aria-hidden /> : null}
                      </span>
                      <div className="min-w-0">
                        <span className="font-medium">{item.label}</span>
                        <span className="ml-1.5 font-mono text-[11px] text-ink-faint">{item.code}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.count > 0 ? (
                        <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {item.count} 台
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={(e) => selectSingleAndClose(item.code, e)}
                        className="hidden cursor-pointer rounded bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted hover:text-ink group-hover:inline-block"
                      >
                        仅此
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Footer */}
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-panel-border pt-2.5">
            <span className="text-[11px] text-ink-muted">
              {hasSelection ? `将仅同步 ${selectedRegions.length} 个区域` : '默认扫描全部区域'}
            </span>
            <Button
              size="xs"
              variant="primary"
              disabled={disabled}
              onClick={() => {
                setOpen(false)
                onSyncNow(selectedRegions)
              }}
            >
              <RefreshCw size={11} aria-hidden />
              {hasSelection ? '同步所选' : '全量同步'}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
