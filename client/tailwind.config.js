/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          obsidian: 'var(--brand-obsidian, #030407)',
          surface: 'var(--brand-surface, #0B0E17)',
          elevated: 'var(--brand-surface-elevated, #111624)',
          cobalt: 'var(--brand-cobalt, #1558C9)',
          cobaltDark: 'var(--brand-cobalt-dark, #1045A1)',
          volt: 'var(--brand-volt, #D4FF24)',
          border: 'var(--brand-border, #1C2640)',
          bg: 'var(--brand-bg, #030407)',
          text: 'var(--brand-text, #F1F5FF)',
          muted: 'var(--brand-muted, #94A3C0)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        blueGlow: '0 10px 35px rgba(21, 88, 201, 0.35)',
        voltGlow: '0 8px 25px rgba(212, 255, 36, 0.22)',
        cardBlue: '0 8px 28px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};
