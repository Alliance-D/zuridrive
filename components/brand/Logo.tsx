/**
 * The ZuriDrive logo: a Z drawn as a winding hillside road, with a sun dot.
 *
 * The mark is the road and sun from the design file (public/brand/*.svg),
 * drawn inline so its colour can follow the background: green on light,
 * white on the brand green. The sun stays yellow on both.
 *
 * Keep clear space equal to the sun dot's diameter on every side.
 */

type Tone = "brand" | "white";

const ROAD = {
  outer:
    "M5.3125 0H25.1562C27.8125 0 29.2188 1.09375 29.2188 2.8125C29.2188 4.21875 28.2812 5.15625 26.875 6.25L8.75 19.6875H27.0312C27.8125 19.6875 28.4375 20.3125 28.4375 21.0938C28.4375 21.875 27.8125 22.5 27.0312 22.5H7.96875C5.78125 22.5 4.375 21.7188 4.375 20.3125C4.375 19.2188 5.15625 18.2812 6.40625 17.3438L25.1562 3.4375C25.625 3.125 25.9375 2.8125 25.1562 2.8125H5.3125C4.53125 2.8125 3.90625 2.1875 3.90625 1.40625C3.90625 0.625 4.53125 0 5.3125 0Z",
  inner:
    "M5.3125 4.6875H20.4688C22.0312 4.6875 22.6562 6.5625 21.4062 7.5L4.375 20.3125C3.28125 21.0938 2.8125 21.875 2.8125 22.6562C2.8125 23.9062 4.0625 24.375 6.09375 24.375H27.0312C27.8125 24.375 28.4375 25 28.4375 25.7812C28.4375 26.5625 27.8125 27.1875 27.0312 27.1875H6.09375C2.34375 27.1875 0 25.625 0 22.8125C0 20.9375 1.09375 19.375 2.65625 18.125L16.875 7.5H5.3125C4.53125 7.5 3.90625 6.875 3.90625 6.09375C3.90625 5.3125 4.53125 4.6875 5.3125 4.6875Z",
};

export function LogoMark({
  size = 32,
  tone = "brand",
  className,
}: {
  size?: number;
  tone?: Tone;
  className?: string;
}) {
  const road = tone === "white" ? "#FFFFFF" : "#164A37";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden
      className={className}
    >
      {/* Placed as in the design: road inset 7.81% left / 19.53% top, sun
          inset 80.47% left / 7.42% top of a 40-unit square. */}
      <g transform="translate(3.125 7.8125)" fill={road}>
        <path d={ROAD.outer} />
        <path d={ROAD.inner} />
      </g>
      <circle cx="34.22" cy="5" r="2.03" fill="#F5B700" />
    </svg>
  );
}

/** Mark plus wordmark. 32px mark and 24px name at the default size. */
export default function Logo({
  tone = "brand",
  size = "md",
  className = "",
}: {
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims = {
    sm: { mark: 26, text: "text-[20px] tracking-[-0.6px]" },
    md: { mark: 32, text: "text-[24px] tracking-[-0.72px]" },
    lg: { mark: 56, text: "text-[40px] tracking-[-1.2px]" },
  }[size];
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={dims.mark} tone={tone} className="shrink-0" />
      <span
        className={`font-display font-bold leading-none ${dims.text} ${
          tone === "white" ? "text-white" : "text-brand"
        }`}
      >
        ZuriDrive
      </span>
    </span>
  );
}
