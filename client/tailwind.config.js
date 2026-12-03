/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#050507',
          900: '#0B0C10',
          850: '#0E1016',
          800: '#141720',
          750: '#1B1F2B',
        },
        brand: {
          gold: '#F5B942',
          goldHover: '#FFD166',
          sky: '#38BDF8',
          skyHover: '#7DD3FC',
          violet: '#A855F7',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        goldGlow: '0 0 28px rgba(245, 185, 66, 0.25)',
        skyGlow: '0 0 24px rgba(56, 189, 248, 0.25)',
      },
    },
  },
  plugins: [],
};
