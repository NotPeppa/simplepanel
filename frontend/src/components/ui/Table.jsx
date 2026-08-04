export function Table({ children, className = '' }) {
  return (
    <div className={`overflow-x-auto rounded-xl border border-zinc-800 ${className}`}>
      <table className="min-w-full text-sm">{children}</table>
    </div>
  )
}

export function THead({ children }) {
  return (
    <thead className="bg-zinc-900/90 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
      {children}
    </thead>
  )
}

export function Th({ children, className = '' }) {
  return <th className={`px-3 py-2.5 text-left font-semibold ${className}`}>{children}</th>
}

export function TBody({ children }) {
  return <tbody className="divide-y divide-zinc-800/80">{children}</tbody>
}

export function Tr({ children, className = '' }) {
  return <tr className={`transition-colors hover:bg-zinc-800/30 ${className}`}>{children}</tr>
}

export function Td({ children, className = '' }) {
  return <td className={`px-3 py-2.5 align-middle text-zinc-200 ${className}`}>{children}</td>
}
