/** @type {import('tailwindcss').Config} */

// HADES design system — single "signal amber" accent over a neutral near-black canvas.
// Tailwind's default `amber` already equals our accent (500 = #f59e0b), so `amber-*`
// utilities ARE the brand accent. We additionally remap the full `indigo` scale to amber
// as a safety net so any legacy indigo usage stays on-brand instead of reintroducing the
// old rainbow. emerald / rose remain Tailwind defaults and are used only as semantic
// status colors (done / danger).
const amberScale = {
  50: '#fffbeb',
  100: '#fef3c7',
  200: '#fde68a',
  300: '#fcd34d',
  400: '#fbbf24',
  500: '#f59e0b',
  600: '#d97706',
  700: '#b45309',
  800: '#92400e',
  900: '#78350f',
  950: '#451a03',
  DEFAULT: '#f59e0b',
};

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // App canvas & elevated surfaces (dark-first, faintly warm neutral)
        canvas: '#0a0a0b',
        surface: {
          DEFAULT: '#101013',
          raised: '#16161a',
          hover: '#1d1d22',
        },
        line: 'rgba(255,255,255,0.08)',
        // Single brand accent — signal amber / gold
        accent: amberScale,
        primary: amberScale,
        // Safety net: legacy indigo -> amber so stray usages stay on-brand
        indigo: amberScale,
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      letterSpacing: {
        label: '0.14em',
      },
      boxShadow: {
        'glow-accent': '0 0 0 1px rgba(245,158,11,0.35), 0 10px 40px -12px rgba(245,158,11,0.45)',
        'elev': '0 1px 2px rgba(0,0,0,0.04), 0 8px 24px -12px rgba(0,0,0,0.12)',
      },
      animation: {
        'pulse-slow': 'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'float': 'float 6s ease-in-out infinite',
        'shimmer': 'shimmer 1.6s ease-in-out infinite',
        'fade-in': 'fade-in 0.4s ease-out both',
        'slide-up': 'slide-up 0.5s cubic-bezier(0.16,1,0.3,1) both',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
