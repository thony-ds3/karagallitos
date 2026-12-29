/**
 * Logo: tres gallitos unidos (SVG inline, sin dependencias externas).
 */
export default function Logo({ size = 72 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label="K'aragallitos">
      <rect x="4" y="4" width="112" height="112" rx="22" fill="#2B1408" />
      <rect x="14" y="14" width="92" height="92" rx="16" fill="#FFF8E1" />
      {/* Gallo 1 */}
      <g transform="translate(20,30) scale(0.72)">
        <ellipse cx="26" cy="56" rx="24" ry="22" fill="#C8102E" />
        <circle cx="44" cy="30" r="13" fill="#C8102E" />
        <path d="M56 30 L64 26 L56 34 Z" fill="#FFC20E" />
        <path d="M40 16 L46 8 L42 18 Z" fill="#FFC20E" />
        <path d="M44 38 L50 44 L44 42 Z" fill="#FFC20E" />
        <circle cx="46" cy="29" r="2.2" fill="#2B1408" />
        <path d="M12 70 L30 88 L44 72 Z" fill="#FFC20E" />
        <rect x="20" y="74" width="14" height="14" rx="4" fill="#2B1408" />
      </g>
      {/* Gallo 2 (centro, más grande) */}
      <g transform="translate(48,22) scale(0.85)">
        <ellipse cx="26" cy="58" rx="26" ry="24" fill="#C8102E" />
        <circle cx="46" cy="30" r="14" fill="#C8102E" />
        <path d="M59 30 L68 25 L59 35 Z" fill="#FFC20E" />
        <path d="M42 15 L49 6 L44 18 Z" fill="#FFC20E" />
        <path d="M46 39 L53 46 L46 43 Z" fill="#FFC20E" />
        <circle cx="48" cy="29" r="2.4" fill="#2B1408" />
        <path d="M10 73 L30 92 L46 74 Z" fill="#FFC20E" />
        <rect x="20" y="78" width="15" height="15" rx="4" fill="#2B1408" />
      </g>
      {/* Gallo 3 */}
      <g transform="translate(76,30) scale(0.72)">
        <ellipse cx="26" cy="56" rx="24" ry="22" fill="#C8102E" />
        <circle cx="44" cy="30" r="13" fill="#C8102E" />
        <path d="M56 30 L64 26 L56 34 Z" fill="#FFC20E" />
        <path d="M40 16 L46 8 L42 18 Z" fill="#FFC20E" />
        <path d="M44 38 L50 44 L44 42 Z" fill="#FFC20E" />
        <circle cx="46" cy="29" r="2.2" fill="#2B1408" />
        <path d="M12 70 L30 88 L44 72 Z" fill="#FFC20E" />
        <rect x="20" y="74" width="14" height="14" rx="4" fill="#2B1408" />
      </g>
      {/* Unión */}
      <path d="M60 84 Q60 98 60 104" stroke="#FFC20E" strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="60" cy="106" r="5" fill="#FFC20E" />
    </svg>
  );
}
