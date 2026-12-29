interface Props {
  variant?: "dusk" | "frost" | "light" | "dark";
  uid: string;
  className?: string;
}
import "@/styles/Wallpaper.css";
export default function Wallpaper(props: Props) {
  /**
   * Bespoke silk-flow wallpaper used inside the desktop stages.
   * Variants map to the Windocker appearance presets.
   */

  const { variant = "dusk", uid, className } = props;

  const palettes = {
    dusk: {
      bgA: "#0a2830",
      bgB: "#041014",
      bgC: "#0a343d",
      glowA: "#3cf5b8",
      glowB: "#1d3bff",
      ribbonA: ["#8dffe2", "#1ea8a4", "#0a4052"],
      ribbonB: ["#4e68ff", "#1838b4", "#0a1c58"],
      hi: "#d6fff4",
      glowOpacity: 0.42,
    },
    frost: {
      bgA: "#2b424c",
      bgB: "#132227",
      bgC: "#324e58",
      glowA: "#e4f4f7",
      glowB: "#8fb6d8",
      ribbonA: ["#f5fbfc", "#a3bfca", "#4a6572"],
      ribbonB: ["#c1dbe5", "#6b8a97", "#273a43"],
      hi: "#ffffff",
      glowOpacity: 0.3,
    },
    light: {
      bgA: "#f4f6f4",
      bgB: "#e2ebeb",
      bgC: "#eef2f7",
      glowA: "#a7ebe0",
      glowB: "#b9c8ff",
      ribbonA: ["#ffffff", "#d3e7e8", "#9dc4ca"],
      ribbonB: ["#e9eeff", "#b6c9f2", "#8fafdd"],
      hi: "#ffffff",
      glowOpacity: 0.55,
    },
    dark: {
      bgA: "#0d1a1e",
      bgB: "#040a0c",
      bgC: "#12262b",
      glowA: "#38e7c3",
      glowB: "#2637d6",
      ribbonA: ["#61e6d0", "#15616b", "#092c34"],
      ribbonB: ["#4b5cf0", "#1a2a84", "#09113c"],
      hi: "#c4f8ed",
      glowOpacity: 0.34,
    },
  } as const;

  const p = palettes[variant];
  return (
    <>
      {" "}
      <div className={["wd-wallpaper", className].filter(Boolean).join(" ")} aria-hidden="true">
        <svg viewBox="0 0 800 620" preserveAspectRatio="xMidYMid slice" role="presentation">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={p.bgA} />
              <stop offset="0.52" stopColor={p.bgC} />
              <stop offset="1" stopColor={p.bgB} />
            </linearGradient>
            <radialGradient id={`${uid}-glow`} cx="72%" cy="86%" r="70%">
              <stop offset="0" stopColor={p.glowA} stopOpacity={p.glowOpacity} />
              <stop offset="0.42" stopColor={p.glowB} stopOpacity={p.glowOpacity * 0.55} />
              <stop offset="1" stopColor={p.glowB} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${uid}-glow2`} cx="12%" cy="6%" r="60%">
              <stop offset="0" stopColor={p.glowB} stopOpacity={p.glowOpacity * 0.5} />
              <stop offset="1" stopColor={p.glowB} stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${uid}-ra`} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor={p.ribbonA[2]} stopOpacity="0.05" />
              <stop offset="0.35" stopColor={p.ribbonA[1]} stopOpacity="0.72" />
              <stop offset="0.7" stopColor={p.ribbonA[0]} stopOpacity="0.9" />
              <stop offset="1" stopColor={p.ribbonA[0]} stopOpacity="0.15" />
            </linearGradient>
            <linearGradient id={`${uid}-rb`} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor={p.ribbonB[2]} stopOpacity="0.05" />
              <stop offset="0.45" stopColor={p.ribbonB[1]} stopOpacity="0.7" />
              <stop offset="0.78" stopColor={p.ribbonB[0]} stopOpacity="0.85" />
              <stop offset="1" stopColor={p.ribbonB[0]} stopOpacity="0.12" />
            </linearGradient>
            <linearGradient id={`${uid}-hair`} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor={p.hi} stopOpacity="0" />
              <stop offset="0.45" stopColor={p.hi} stopOpacity="0.55" />
              <stop offset="1" stopColor={p.hi} stopOpacity="0" />
            </linearGradient>
            <filter id={`${uid}-blurL`} x="-20%" y="-30%" width="140%" height="160%">
              <feGaussianBlur stdDeviation="20" />
            </filter>
            <filter id={`${uid}-blurM`} x="-20%" y="-30%" width="140%" height="160%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
            <filter id={`${uid}-blurS`} x="-10%" y="-20%" width="120%" height="140%">
              <feGaussianBlur stdDeviation="2.4" />
            </filter>
          </defs>

          <rect width="800" height="620" fill={`url(#${uid}-bg)`} />
          <rect width="800" height="620" fill={`url(#${uid}-glow2)`} />
          <rect width="800" height="620" fill={`url(#${uid}-glow)`} />

          <g filter={`url(#${uid}-blurL)`}>
            <path
              d="M-60 520 C 110 470 190 372 360 338 C 530 304 650 290 860 128 L 860 284 C 668 398 520 408 372 452 C 232 494 120 566 -60 622 Z"
              fill={`url(#${uid}-ra)`}
              opacity="0.72"
            />
            <path
              d="M-60 332 C 120 308 250 226 430 184 C 590 146 716 128 860 26 L 860 118 C 700 214 552 254 404 288 C 234 328 120 392 -60 434 Z"
              fill={`url(#${uid}-rb)`}
              opacity="0.58"
            />
            <path
              d="M-40 604 C 150 560 250 466 432 432 C 600 400 720 386 860 272 L 860 372 C 724 486 590 514 444 554 C 268 602 150 646 -40 680 Z"
              fill={`url(#${uid}-rb)`}
              opacity="0.3"
            />
          </g>

          <g fill="none" filter={`url(#${uid}-blurM)`} strokeLinecap="round">
            <path
              d="M-30 470 C 140 420 230 330 400 296 C 560 264 682 240 860 92"
              stroke={`url(#${uid}-ra)`}
              strokeWidth="30"
              opacity="0.45"
            />
            <path
              d="M-40 300 C 130 276 270 198 440 156 C 598 118 724 96 860 8"
              stroke={`url(#${uid}-rb)`}
              strokeWidth="20"
              opacity="0.42"
            />
          </g>

          <g
            fill="none"
            filter={`url(#${uid}-blurS)`}
            stroke={`url(#${uid}-hair)`}
            strokeLinecap="round"
          >
            <path
              d="M-30 418 C 150 370 250 292 424 252 C 588 214 706 192 860 52"
              strokeWidth="1.6"
              opacity="0.8"
            />
            <path
              d="M-30 424 C 150 376 250 298 424 258 C 588 220 706 198 860 58"
              strokeWidth="0.8"
              opacity="0.5"
            />
            <path
              d="M-20 356 C 160 320 280 240 460 196 C 612 160 742 132 850 40"
              strokeWidth="1"
              opacity="0.5"
            />
            <path
              d="M-30 556 C 140 514 240 436 420 402 C 592 370 720 352 860 236"
              strokeWidth="1.2"
              opacity="0.45"
            />
            <path d="M-30 130 C 170 158 300 108 470 74" strokeWidth="1" opacity="0.2" />
          </g>

          <g fill={p.hi} opacity="0.5">
            <circle cx="662" cy="120" r="1.4" />
            <circle cx="720" cy="74" r="1" />
            <circle cx="590" cy="182" r="1.1" />
            <circle cx="120" cy="152" r="1.1" opacity="0.5" />
            <circle cx="248" cy="96" r="0.9" opacity="0.5" />
          </g>
        </svg>
      </div>
    </>
  );
}
