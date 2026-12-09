export function ProviderBadge({ provider, size = 'sm', className = '' }) {
  const p = (provider || '').toLowerCase()
  const isAws = p === 'aws'
  const isDo = p === 'do' || p === 'digitalocean'

  const sizeCls = size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'

  if (isAws) {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 font-semibold tracking-wide text-amber-700 dark:text-amber-300 ${sizeCls} ${className}`}
      >
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
        AWS
      </span>
    )
  }

  if (isDo) {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 font-semibold tracking-wide text-sky-700 dark:text-sky-300 ${sizeCls} ${className}`}
      >
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-sky-500 dark:bg-sky-400" />
        DigitalOcean
      </span>
    )
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-panel-border bg-surface-2 font-medium uppercase text-ink-muted ${sizeCls} ${className}`}
    >
      {provider || 'Unknown'}
    </span>
  )
}

const RESOURCE_STYLE = {
  ec2: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  lightsail: 'border-orange-500/25 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  droplet: 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300',
}

export function ResourceTypeBadge({ type, className = '' }) {
  const key = (type || '').toLowerCase()
  const cls = RESOURCE_STYLE[key] || 'border-panel-border bg-surface-2 text-ink-secondary'
  const label = key === 'ec2' ? 'EC2' : key === 'lightsail' ? 'Lightsail' : key === 'droplet' ? 'Droplet' : type || '-'
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${cls} ${className}`}
    >
      {label}
    </span>
  )
}
