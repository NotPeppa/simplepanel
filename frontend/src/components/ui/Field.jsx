const controlClass =
  'w-full min-h-10 rounded-xl border border-zinc-700/90 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none transition-all duration-200 placeholder:text-zinc-500 hover:border-zinc-600 focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/30 disabled:cursor-not-allowed disabled:opacity-50'

export function Field({ label, hint, required, className = '', children }) {
  return (
    <label className={`block text-sm ${className}`}>
      {label && (
        <span className="mb-1.5 block text-xs font-medium text-zinc-300">
          {label}
          {required ? <span className="ml-0.5 text-rose-400">*</span> : null}
        </span>
      )}
      {children}
      {hint ? <span className="mt-1 block text-[11px] leading-relaxed text-zinc-500">{hint}</span> : null}
    </label>
  )
}

export function Input({ className = '', ...props }) {
  return <input className={`${controlClass} ${className}`} {...props} />
}

export function Select({ className = '', children, ...props }) {
  return (
    <select className={`${controlClass} ${className}`} {...props}>
      {children}
    </select>
  )
}

export function Textarea({ className = '', ...props }) {
  return <textarea className={`${controlClass} min-h-24 resize-y ${className}`} {...props} />
}
