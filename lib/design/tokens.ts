// =============================================================================
// ZuriDrive — Colour tokens
//
// THE single source of truth for brand colour. Imported by tailwind.config.ts,
// and mirrored into the CSS custom properties in app/globals.css.
//
// This exists because the codebase had ~1,700 hard-coded hex literals like
// bg-[#1B4332] scattered across 121 files, plus a parallel set of CSS variables
// that had already drifted from them — the marketing pages used #FAF8F4 for the
// page background while every app screen used #F7F5F0. Nobody chose that; it
// happened because there was no one place to look.
//
// Rules:
//   • Never write a hex literal in a component. Use a token.
//   • Adding a colour means adding it here first.
//   • The values in globals.css :root must match this file.
// =============================================================================

export const colors = {
  /** Zuri Green. The brand: primary actions, links, the logo. */
  brand: {
    DEFAULT: "#164A37",
    dark: "#123D2D", // hover/pressed
    /** Night Green: the hero and the footer. */
    darkest: "#0B2A1E",
    deep: "#12402F",
    deepest: "#0E3426",
    light: "#1F6B50",
    /** Legible on a brand-coloured background (--color-text-on-brand-muted). */
    tint: "#DCEFE5",
    /** Mint: selected rows, success tint, soft panels. */
    wash: "#EEF7F2",
  },

  /**
   * Sun. Highlights, ratings and the marketing call to action on dark green.
   *
   * DEFAULT is a fill colour and fails as text on white. `ink` is the readable
   * version for anywhere the yellow carries words rather than decorates them.
   */
  accent: {
    DEFAULT: "#F5B700",
    /** The sun as text on a light background: 5.0:1 on white. */
    ink: "#8A6500",
    light: "#FFC933",
    dark: "#8A6500",
    strong: "#FFC21A",
    mid: "#F5B700",
    deep: "#C79400",
    soft: "#FBDB80",
    pale: "#FFD54D",
    wash: "#FFF6D6",
  },

  /** Mist: the page background. A cool, barely green grey. */
  bone: "#F6F8F6",

  /** Raised and sunken surfaces, and borders. */
  sand: {
    DEFAULT: "#EEF1EF",
    light: "#E8ECEA",
    /** --color-border-default: hairlines and card borders. */
    dark: "#E1E6E3",
    /** --color-border-strong: inputs and secondary buttons. */
    darker: "#C9D0CC",
    edge: "#C9D0CC",
    warm: "#E5E9E7",
    mute: "#B5BDB9",
  },

  /** Text. Darkest first. All pass WCAG AA on white and on the page. */
  ink: {
    DEFAULT: "#18201D",
    black: "#0A0F0D",
    muted: "#36403C",
    /** --color-text-secondary: 5.5:1 on white, 5.2:1 on the page. */
    soft: "#5F6B66",
    faint: "#5F6B66",
    line: "#E1E6E3",
  },

  /** Informational, distinct from the reserved status colours. */
  info: {
    DEFAULT: "#1E40AF",
    bg: "#DBEAFE",
  },

  // Status colours are reserved. They never double as a chart series or a
  // decorative fill: if green means "good" in one place it cannot mean
  // "category 3" in another.
  success: {
    DEFAULT: "#166534",
    bg: "#DCFCE7",
  },

  danger: {
    /** The warmer red used for form validation. */
    error: "#C0392B",
    DEFAULT: "#991B1B",
    strong: "#B91C1C",
    soft: "#FCA5A5",
    bg: "#FEE2E2",
    tint: "#FEF2F2",
  },

  warning: {
    DEFAULT: "#7C5E10",
    strong: "#B7791F",
    dark: "#92400E",
    bg: "#FEF7E6",
    tint: "#FEF3C7",
    pale: "#FFFBEB",
  },
} as const;

/**
 * Maps every hex literal that was previously written inline to its token.
 * Kept so the migration is auditable, and so a stray literal reintroduced in a
 * future patch can be traced back to what it should have been.
 */
export const LEGACY_HEX_TO_TOKEN: Record<string, string> = {
  "#1B4332": "brand",
  "#163828": "brand-dark",
  "#0F2B1F": "brand-darkest",
  "#2D6A4F": "brand-light",
  "#A7D1BF": "brand-tint",
  "#D4A017": "accent",
  "#96700D": "accent-ink",
  "#F7F5F0": "bone",
  "#F0EDE8": "sand",
  "#EDE7DC": "sand-light",
  "#E5E0D8": "sand-dark",
  "#D4CFC8": "sand-darker",
  "#DDD5C8": "sand-edge",
  "#0A0A0A": "ink-black",
  "#1C1C1C": "ink",
  "#374151": "ink-muted",
  "#5B6472": "ink-soft",
  "#656B78": "ink-faint",
  "#166534": "success",
  "#DCFCE7": "success-bg",
  "#991B1B": "danger",
  "#C0392B": "danger-error",
  "#B91C1C": "danger-strong",
  "#FCA5A5": "danger-soft",
  "#FEE2E2": "danger-bg",
  "#FEF2F2": "danger-tint",
  "#7C5E10": "warning",
  "#B7791F": "warning-strong",
  "#92400E": "warning-dark",
  "#FEF7E6": "warning-bg",
  "#FEF3C7": "warning-tint",
};
