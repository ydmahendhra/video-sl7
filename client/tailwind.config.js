/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: 'var(--brand-navy, #0B1B3B)',
          royal: 'var(--brand-royal, #1D4ED8)',
          blue: 'var(--brand-blue, #2563EB)',
          sky: 'var(--brand-sky, #38BDF8)',
          ice: 'var(--brand-ice, #EFF6FF)',
          border: 'var(--brand-border, #DBEAFE)',
          surface: 'var(--brand-surface, #FFFFFF)',
          bg: 'var(--brand-bg, #F8FAFC)',
          text: 'var(--brand-text, #0F172A)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        blueGlow: '0 10px 30px rgba(37, 99, 235, 0.18)',
        cardBlue: '0 4px 20px rgba(15, 23, 42, 0.06)',
      },
    },
  },
  plugins: [],
};
