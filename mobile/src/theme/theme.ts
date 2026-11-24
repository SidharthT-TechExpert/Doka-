/**
 * Doga Music Design System
 * Premium, minimal, dark-mode music streaming aesthetic.
 */

export const colors = {
  // Backgrounds
  bgPrimary: '#080A09', // Deep near-black AMOLED background
  bgSecondary: '#121614', // Subtle charcoal tone for containers
  bgElevated: '#1A211D', // Elevated surfaces, sheets, cards
  bgCard: '#151B17', // Content cards and list items
  bgGlass: 'rgba(21, 27, 23, 0.85)', // Glassmorphism overlays

  // Brand Accent (Emerald Green)
  primary: '#19C66A', // Vibrant primary emerald
  primaryHover: '#15B25E',
  primaryDark: '#0D7B40',
  primaryGlow: 'rgba(25, 198, 106, 0.18)',
  primaryMuted: 'rgba(25, 198, 106, 0.10)',

  // Text Hierarchy
  textPrimary: '#FFFFFF', // Crisp white headings and titles
  textSecondary: '#A2AEA6', // Soft muted grey-green for subtitles and artists
  textMuted: '#647269', // Subtle timestamps, track numbers, borders
  textDark: '#080A09', // Dark text on bright primary pills

  // Surface Strokes & Borders
  borderSubtle: 'rgba(255, 255, 255, 0.06)',
  borderLight: 'rgba(255, 255, 255, 0.12)',
  borderActive: 'rgba(25, 198, 106, 0.35)',

  // Semantic
  error: '#FF4D4D',
  warning: '#FFAA00',
  offlineGreen: '#19C66A',
  likedPurple: '#6D28D9',
  likedGradient: ['#7C3AED', '#4C1D95'] as const,
  playerGradient: ['#0C2718', '#0A1C12', '#080A09', '#050605'] as const,
  heroGradient: ['#123620', '#0D2115', '#080A09'] as const,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  bottomInset: 148, // Generous space to clear persistent MiniPlayer + Bottom Navigation
};

export const radii = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,
};

export const typography = {
  brand: {
    fontSize: 22,
    fontWeight: '900' as const,
    letterSpacing: -0.5,
    color: colors.textPrimary,
  },
  h1: {
    fontSize: 26,
    fontWeight: '800' as const,
    letterSpacing: -0.6,
    color: colors.textPrimary,
  },
  h2: {
    fontSize: 20,
    fontWeight: '800' as const,
    letterSpacing: -0.4,
    color: colors.textPrimary,
  },
  h3: {
    fontSize: 17,
    fontWeight: '700' as const,
    letterSpacing: -0.3,
    color: colors.textPrimary,
  },
  body: {
    fontSize: 14,
    fontWeight: '500' as const,
    color: colors.textPrimary,
  },
  bodyMuted: {
    fontSize: 13,
    fontWeight: '400' as const,
    color: colors.textSecondary,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500' as const,
    color: colors.textMuted,
  },
  badge: {
    fontSize: 10,
    fontWeight: '800' as const,
    letterSpacing: 0.5,
  },
};
