export function Table({ children, className = '' }) {
  return (
    <div className={`overflow-x-auto rounded-xl border border-panel-border bg-surface/60 ${className}`}>
      <table className="min-w-full border-collapse text-sm">{children}</table>
    </div>
  )
}

export function THead({ children }) {
  return (
    <thead className="border-b border-panel-border bg-surface-2/85 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
      {children}
    </thead>
  )
}

export function Th({ children, className = '' }) {
  return <th className={`whitespace-nowrap px-4 py-3 text-left font-semibold ${className}`}>{children}</th>
}

export function TBody({ children }) {
  return <tbody className="divide-y divide-panel-border/75">{children}</tbody>
}

export function Tr({ children, className = '' }) {
  return <tr className={`transition-colors hover:bg-surface-2/70 ${className}`}>{children}</tr>
}

export function Td({ children, className = '' }) {
  return <td className={`px-4 py-3 align-middle text-ink ${className}`}>{children}</td>
}
