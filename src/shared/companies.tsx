import type { ReactNode } from 'react'

const COMPANIES = [
  { color: '#E4572E', name: 'Полоса' },
  { color: '#2F6FB0', name: 'Ромб' },
  { color: '#3E8E5A', name: 'Чешуя' },
  { color: '#D79B1E', name: 'Точка' },
  { color: '#8A4F9E', name: 'Шеврон' },
] as const

const PATTERNS: readonly ReactNode[] = [
  <path key="stripes" d="M4 0v12M10 0v12" />,
  <path key="diamonds" d="M6 1 11 6 6 11 1 6Z" />,
  <path key="scales" d="M0 3a6 6 0 0 0 12 0M-6 9a6 6 0 0 0 12 0M6 9a6 6 0 0 0 12 0" />,
  <circle key="dots" cx="6" cy="6" r="2.2" fill="#F3E7D0" />,
  <path key="chevrons" d="M1 1l5 5-5 5M7 1l5 5-5 5" />,
]

/** Companies differ by hull pattern as well as by colour. Render once per SVG that uses `companyFill`. */
export function CompanyPatterns() {
  return (
    <defs>
      {COMPANIES.map(({ color }, index) => (
        <pattern key={color} id={`company-${index}`} width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill={color} />
          <g fill="none" stroke="#F3E7D0" strokeWidth="1.6">
            {PATTERNS[index]}
          </g>
        </pattern>
      ))}
    </defs>
  )
}

export function CompanyBadge({ color, width = 48 }: { color: number; width?: number }) {
  return (
    <svg viewBox="0 0 48 26" width={width} role="img" aria-label={`Компания «${COMPANIES[color]?.name ?? '?'}»`}>
      <CompanyPatterns />
      <ellipse cx="24" cy="11" rx="22" ry="10" fill={`url(#company-${color})`} stroke="#1B1F24" strokeWidth="1.5" />
      <rect x="18" y="20" width="12" height="5" rx="1.5" fill="#F3E7D0" stroke="#1B1F24" />
    </svg>
  )
}
