import { useId } from 'react'

export function BrandWordmark({ className = '' }) {
  return (
    <span className={`font-extrabold tracking-tight text-ink ${className}`}>
      Simple<span className="text-brand-600 dark:text-brand-400">Panel</span>
    </span>
  )
}

export default function BrandLogo({ size = 38, pulse = false, className = '' }) {
  const rawId = useId()
  const uid = `sp-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex shrink-0 select-none items-center justify-center rounded-[23%] shadow-card transition-transform duration-200 hover:scale-[1.03] ${className}`}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="block h-full w-full drop-shadow-sm"
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#14213A" />
            <stop offset="55%" stopColor="#0B1324" />
            <stop offset="100%" stopColor="#070C17" />
          </linearGradient>
          <radialGradient id={`${uid}-glow`} cx="24%" cy="18%" r="76%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.3" />
            <stop offset="65%" stopColor="#0EA5E9" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-eglow`} cx="72%" cy="28%" r="38%">
            <stop offset="0%" stopColor="#34D399" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-rim`} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.72" />
            <stop offset="48%" stopColor="#38BDF8" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#1E293B" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={`${uid}-low`} x1="18" y1="28" x2="48" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
          <linearGradient id={`${uid}-top`} x1="15" y1="14" x2="38" y2="35" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#93DBFD" />
          </linearGradient>
          <linearGradient id={`${uid}-dot`} x1="42" y1="14" x2="48" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6EE7B7" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
          <clipPath id={`${uid}-fold`}>
            <path d="M 0 0 H 64.5 L 26.5 38 H 0 Z" />
          </clipPath>
        </defs>

        {/* Obsidian Jewel Squircle Tile */}
        <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${uid}-bg)`} />
        <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${uid}-glow)`} />
        <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${uid}-eglow)`} />
        <rect
          x="2.75"
          y="2.75"
          width="58.5"
          height="58.5"
          rx="14.25"
          stroke={`url(#${uid}-rim)`}
          strokeWidth="1.5"
        />

        {/* Dual-Plane Folded Geometric S */}
        <path
          d="M 35.8 18 H 25.5 A 7 7 0 0 0 25.5 32 H 38.5 A 7 7 0 0 1 38.5 46 H 19.2"
          stroke={`url(#${uid}-low)`}
          strokeWidth="7.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 35.8 18 H 25.5 A 7 7 0 0 0 25.5 32 H 38.5"
          stroke={`url(#${uid}-top)`}
          strokeWidth="7.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          clipPath={`url(#${uid}-fold)`}
        />

        {/* Active Cloud Node Beacon */}
        <circle
          cx="45.2"
          cy="18"
          r="5.8"
          fill="#34D399"
          fillOpacity="0.24"
          className={pulse ? 'animate-pulse' : ''}
        />
        <circle cx="45.2" cy="18" r="3.6" fill={`url(#${uid}-dot)`} />
      </svg>
    </div>
  )
}
