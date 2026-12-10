/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          obsidian: 'var(--brand-obsidian, #030407)',
          cobalt: 'var(--brand-cobalt, #1558C9)',
          cobaltDark: 'var(--brand-cobalt-dark, #1045A1)',
          volt: 'var(--brand-volt, #D4FF24)',
          ice: 'var(--brand-ice, #EEF3FC)',
          border: 'var(--brand-border, #DCE6F9)',
          surface: 'var(--brand-surface, #FFFFFF)',
          bg: 'var(--brand-bg, #F4F7FB)',
          text: 'var(--brand-text, #030407)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        blueGlow: '0 10px 30px rgba(21, 88, 201, 0.22)',
        cardBlue: '0 4px 20px rgba(3, 4, 7, 0.06)',
      },
    },
  },
  plugins: [],
};
