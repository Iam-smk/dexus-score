import { useId } from 'react';
import { resolveTeamIdentity } from '@/data/teamIdentities';
import { cn } from '@/lib/utils';

function getEmblemPaths(lotId: string, gradUrl: string) {
  switch (lotId) {
    case 'phoenix':
      return (
        <>
          <path
            d="M60 18 L68 38 L94 26 L76 54 L98 62 L70 72 L60 100 L50 72 L22 62 L44 54 L26 26 L52 38 Z"
            fill={gradUrl}
            opacity="0.92"
          />
          <path d="M60 32 L66 52 L60 78 L54 52 Z" fill="#fff" opacity="0.85" />
          <circle cx="60" cy="48" r="5" fill="#fff" />
        </>
      );
    case 'dragons':
      return (
        <>
          <path
            d="M32 24 L46 42 L60 22 L74 42 L88 24 L82 58 L96 72 L60 98 L24 72 L38 58 Z"
            fill={gradUrl}
          />
          <path d="M44 54 L60 44 L76 54 L60 84 Z" fill="#06070B" opacity="0.7" />
          <path d="M48 56 L56 60 L50 66 Z M72 56 L64 60 L70 66 Z" fill="#fff" />
        </>
      );
    case 'pegasus':
      return (
        <>
          <path
            d="M60 22 C74 22 86 30 96 42 L74 52 L92 64 L66 68 L60 96 L54 68 L28 64 L46 52 L24 42 C34 30 46 22 60 22 Z"
            fill={gradUrl}
          />
          <path d="M60 30 L67 52 L60 82 L53 52 Z" fill="#fff" opacity="0.88" />
        </>
      );
    case 'thunderbird':
      return (
        <>
          <path
            d="M22 44 L50 38 L60 18 L70 38 L98 44 L74 60 L82 84 L60 70 L38 84 L46 60 Z"
            fill={gradUrl}
          />
          <path d="M63 30 L50 60 H62 L55 88 L72 54 H60 Z" fill="#fff" />
        </>
      );
    case 'unicorns':
      return (
        <>
          <path d="M60 14 L67 48 L88 64 L60 98 L32 64 L53 48 Z" fill={gradUrl} />
          <path d="M60 16 L63 46 L57 46 Z" fill="#fff" />
          <circle
            cx="60"
            cy="66"
            r="12"
            fill="none"
            stroke="#fff"
            strokeWidth="2.5"
            opacity="0.85"
          />
          <circle cx="60" cy="66" r="4" fill="#fff" />
        </>
      );
    case 'titans':
      return (
        <>
          <path d="M30 28 H90 L96 48 L82 94 H38 L24 48 Z" fill={gradUrl} />
          <path d="M44 38 V84 M60 30 V90 M76 38 V84" stroke="#06070B" strokeWidth="4" />
          <rect x="42" y="52" width="36" height="10" rx="2" fill="#fff" opacity="0.85" />
        </>
      );
    case 'guardians':
      return (
        <>
          <path d="M60 18 L92 30 V60 C92 80 76 94 60 102 C44 94 28 80 28 60 V30 Z" fill={gradUrl} />
          <path
            d="M60 30 L80 38 V58 C80 72 70 82 60 88 C50 82 40 72 40 58 V38 Z"
            fill="#06070B"
            opacity="0.65"
          />
          <path
            d="M60 40 V76 M46 54 H74"
            stroke="#fff"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      );
    case 'warriors':
      return (
        <>
          <path
            d="M28 24 L60 56 L92 24 L84 44 L68 60 L90 88 L76 96 L60 72 L44 96 L30 88 L52 60 L36 44 Z"
            fill={gradUrl}
          />
          <polygon points="60,22 70,38 60,54 50,38" fill="#fff" opacity="0.9" />
        </>
      );
    case 'sentinels':
      return (
        <>
          <polygon points="60,18 86,34 86,78 60,100 34,78 34,34" fill={gradUrl} />
          <polygon points="60,30 74,40 74,72 60,86 46,72 46,40" fill="#06070B" opacity="0.72" />
          <circle cx="60" cy="54" r="9" fill="#fff" />
          <path
            d="M60 36 V42 M60 66 V72 M42 54 H48 M72 54 H78"
            stroke="#fff"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </>
      );
    case 'avengers':
      return (
        <>
          <circle cx="60" cy="60" r="29" fill="none" stroke={gradUrl} strokeWidth="5.5" />
          <g fill="#06070B" stroke="#06070B" strokeWidth="5" strokeLinejoin="round">
            <path d="M32 96 L62 17 H77 V51 L66 43 V35 L43 96 Z" />
            <path d="M66 80 L77 72 V91 H66 Z" />
            <path d="M51 58 H71 V51 L86 62 L71 73 V66 H48 Z" />
          </g>
          <path d="M32 96 L62 17 H77 V51 L66 43 V35 L43 96 Z" fill={gradUrl} />
          <path d="M66 80 L77 72 V91 H66 Z" fill={gradUrl} />
          <path d="M51 58 H71 V51 L86 62 L71 73 V66 H48 Z" fill="#fff" />
        </>
      );
    case 'hurricanes':
      return (
        <>
          <path
            d="M60 20 C84 20 98 36 94 56 C86 38 70 32 54 36 C74 42 88 58 82 78 C72 94 46 98 30 86 C48 92 68 86 74 70 C54 78 32 68 28 48 C32 30 44 20 60 20 Z"
            fill={gradUrl}
          />
          <circle cx="60" cy="60" r="9" fill="#fff" />
        </>
      );
    case 'glaciers':
      return (
        <>
          <polygon points="60,16 86,44 78,86 60,102 42,86 34,44" fill={gradUrl} />
          <path
            d="M60 16 V102 M34 44 L86 44 M42 86 L78 44 M78 86 L42 44"
            stroke="#fff"
            strokeWidth="2"
            opacity="0.8"
          />
        </>
      );
    case 'blaze':
      return (
        <>
          <path
            d="M62 16 C78 34 90 48 86 70 C82 88 70 98 60 100 C42 96 32 82 34 62 C36 46 48 38 52 24 C56 32 58 36 62 16 Z"
            fill={gradUrl}
          />
          <path
            d="M60 44 C70 54 74 66 70 78 C66 86 60 90 54 86 C46 80 46 66 60 44 Z"
            fill="#fff"
            opacity="0.85"
          />
        </>
      );
    case 'falcons':
      return (
        <>
          <path
            d="M20 38 L56 48 L60 22 L64 48 L100 38 L78 62 L90 80 L60 68 L30 80 L42 62 Z"
            fill={gradUrl}
          />
          <path d="M52 54 L60 92 L68 54 L60 44 Z" fill="#fff" opacity="0.88" />
        </>
      );
    case 'panthers':
      return (
        <>
          <path
            d="M32 26 L46 40 H74 L88 26 L92 58 L76 88 L60 98 L44 88 L28 58 Z"
            fill={gradUrl}
          />
          <path d="M40 54 L52 58 L44 64 Z M80 54 L68 58 L76 64 Z" fill="#fff" />
          <path d="M52 76 L60 84 L68 76" stroke="#06070B" strokeWidth="3" fill="none" />
        </>
      );
    case 'griffins':
      return (
        <>
          <path d="M24 32 L52 40 L60 18 L68 40 L96 32 L82 64 L60 98 L38 64 Z" fill={gradUrl} />
          <path d="M48 50 L60 42 L72 50 L60 76 Z" fill="#06070B" opacity="0.65" />
          <circle cx="60" cy="54" r="5" fill="#fff" />
        </>
      );
    case 'frost-wolves':
      return (
        <>
          <path d="M34 22 L48 44 L60 36 L72 44 L86 22 L88 60 L60 98 L32 60 Z" fill={gradUrl} />
          <path
            d="M44 56 L54 60 L48 66 Z M76 56 L66 60 L72 66 Z M60 66 L54 78 H66 Z"
            fill="#fff"
          />
        </>
      );
    case 'hydras':
      return (
        <>
          <path
            d="M30 48 C24 32 36 22 44 34 L50 56 L60 22 L70 56 L76 34 C84 22 96 32 90 48 L74 74 L60 98 L46 74 Z"
            fill={gradUrl}
          />
          <circle cx="38" cy="36" r="3" fill="#fff" />
          <circle cx="60" cy="32" r="3.5" fill="#fff" />
          <circle cx="82" cy="36" r="3" fill="#fff" />
        </>
      );
    case 'cyclops':
      return (
        <>
          <polygon points="60,18 94,42 84,88 60,100 36,88 26,42" fill={gradUrl} />
          <ellipse cx="60" cy="56" rx="22" ry="12" fill="#06070B" />
          <circle cx="60" cy="56" r="8" fill="#fff" />
          <circle cx="60" cy="56" r="3" fill={gradUrl} />
        </>
      );
    case 'celestials':
      return (
        <>
          <ellipse
            cx="60"
            cy="60"
            rx="40"
            ry="16"
            transform="rotate(-28 60 60)"
            fill="none"
            stroke={gradUrl}
            strokeWidth="4"
          />
          <ellipse
            cx="60"
            cy="60"
            rx="40"
            ry="16"
            transform="rotate(28 60 60)"
            fill="none"
            stroke="#fff"
            strokeWidth="2.5"
            opacity="0.7"
          />
          <path d="M60 24 L66 52 L94 60 L66 68 L60 96 L54 68 L26 60 L54 52 Z" fill={gradUrl} />
        </>
      );
    case 'stormbreakers':
      return (
        <>
          <g transform="rotate(-16 60 60)">
            <path
              d="M57 18 C56 38 56 56 55 74 C54 85 52 93 50 100 L59 102 C61 93 62 84 63 72 C64 54 64 38 63 18 Z"
              fill="#fff"
              opacity="0.92"
            />
            <path
              d="M54 28 L31 18 C21 29 21 47 31 58 L54 47 H82 L88 42 V33 L82 28 Z"
              fill={gradUrl}
            />
            <path
              d="M32 21 C25 30 25 46 32 55"
              fill="none"
              stroke="#fff"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M55 29 L64 35 M55 46 L64 41 M80 28 V47"
              stroke="#06070B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
          <path d="M35 66 L26 78 H33 L28 90 L40 75 H33 Z" fill="#fff" opacity="0.92" />
          <path d="M85 54 L77 67 H85 L79 81 L93 63 H84 Z" fill={gradUrl} opacity="0.95" />
        </>
      );
    case 'vipers':
      return (
        <>
          <path d="M40 24 L60 36 L80 24 L86 58 L60 96 L34 58 Z" fill={gradUrl} />
          <path
            d="M48 44 L56 70 L60 56 L64 70 L72 44"
            stroke="#06070B"
            strokeWidth="4"
            fill="none"
            strokeLinejoin="round"
          />
          <path
            d="M46 42 L53 46 M74 42 L67 46"
            stroke="#fff"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      );
    case 'beyonders':
      return (
        <>
          <polygon points="60,16 98,60 60,104 22,60" fill="none" stroke={gradUrl} strokeWidth="5" />
          <polygon points="60,30 84,60 60,90 36,60" fill={gradUrl} opacity="0.85" />
          <circle cx="60" cy="60" r="8" fill="#fff" />
        </>
      );
    case 'meteors':
      return (
        <>
          <path d="M24 94 L62 48 L48 42 L88 22 L72 64 L66 52 Z" fill={gradUrl} />
          <circle cx="74" cy="40" r="10" fill="#fff" opacity="0.9" />
          <path
            d="M20 74 L48 46 M36 96 L64 68"
            stroke="#fff"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.7"
          />
        </>
      );
    case 'terminators':
      return (
        <>
          <path d="M34 26 H86 L92 60 L78 94 H42 L28 60 Z" fill={gradUrl} />
          <rect x="38" y="48" width="44" height="11" rx="3" fill="#06070B" />
          <rect x="44" y="51" width="32" height="5" rx="2" fill="#fff" />
          <path d="M48 76 H72" stroke="#06070B" strokeWidth="4" strokeLinecap="round" />
        </>
      );
    case 'asgardians':
      return (
        <>
          <circle cx="60" cy="60" r="36" fill="none" stroke={gradUrl} strokeWidth="5" />
          <path
            d="M60 20 V100 M34 40 L86 80 M86 40 L34 80"
            stroke={gradUrl}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle cx="60" cy="60" r="10" fill="#fff" />
        </>
      );
    case 'lightbringers':
      return (
        <>
          <path
            d="M60 14 L68 44 L96 32 L76 56 L102 68 L72 72 L82 98 L60 78 L38 98 L48 72 L18 68 L44 56 L24 32 L52 44 Z"
            fill={gradUrl}
          />
          <circle cx="60" cy="60" r="12" fill="#fff" />
        </>
      );
    case 'immortals':
      return (
        <>
          <path
            d="M30 74 C22 50 34 28 54 22 C44 36 44 64 56 84 Z M90 74 C98 50 86 28 66 22 C76 36 76 64 64 84 Z"
            fill={gradUrl}
          />
          <polygon points="60,28 70,54 60,92 50,54" fill="#fff" opacity="0.92" />
        </>
      );
    case 'scorpions':
      return (
        <>
          <path
            d="M60 22 C78 22 86 36 74 48 L62 56 L78 72 L60 98 L42 72 L58 56 L46 48 C34 36 42 22 60 22 Z"
            fill={gradUrl}
          />
          <path d="M60 18 L66 30 L60 36 L54 30 Z" fill="#fff" />
          <path
            d="M36 62 L24 48 L36 38 M84 62 L96 48 L84 38"
            stroke={gradUrl}
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
        </>
      );
    case 'defenders':
      return (
        <>
          <path d="M60 18 L94 32 V62 C94 82 78 96 60 102 C42 96 26 82 26 62 V32 Z" fill={gradUrl} />
          <polygon points="60,34 76,44 76,66 60,82 44,66 44,44" fill="#06070B" opacity="0.7" />
          <polygon points="60,44 68,54 60,72 52,54" fill="#fff" />
        </>
      );
    default:
      return (
        <>
          <path
            d="M60 22 L88 36 V62 C88 79 74 91 60 98 C46 91 32 79 32 62 V36 Z"
            fill={gradUrl}
            opacity="0.88"
          />
          <polygon points="60,36 74,56 60,78 46,56" fill="#06070B" opacity="0.72" />
          <circle cx="60" cy="56" r="5.5" fill="#fff" opacity="0.92" />
        </>
      );
  }
}

export interface TeamLogoProps {
  teamName?: string | null;
  size?: number;
  glow?: boolean;
  className?: string;
}

export function TeamLogo({ teamName, size = 44, glow = false, className }: TeamLogoProps) {
  const uid = useId().replace(/:/g, '');
  const resolved = resolveTeamIdentity(teamName);
  const gradId = `lot-grad-${resolved.id}-${uid}`;
  const gradUrl = `url(#${gradId})`;

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={cn('shrink-0', className)}
      style={
        glow
          ? { filter: `drop-shadow(0 0 14px ${resolved.primaryColor}55)` }
          : undefined
      }
      aria-label={`${resolved.name} official emblem`}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={resolved.primaryColor} />
          <stop offset="100%" stopColor={resolved.secondaryColor} />
        </linearGradient>
      </defs>
      <circle
        cx="60"
        cy="60"
        r="54"
        fill="rgba(6,7,11,0.88)"
        stroke={gradUrl}
        strokeWidth="2.5"
        strokeOpacity="0.75"
      />
      <circle
        cx="60"
        cy="60"
        r="46"
        fill="none"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1"
        strokeDasharray="3 4"
      />
      <g>{getEmblemPaths(resolved.id, gradUrl)}</g>
    </svg>
  );
}
