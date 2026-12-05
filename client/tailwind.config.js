/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#0B1B3B',
          royal: '#1D4ED8',
          blue: '#2563EB',
          sky: '#38BDF8',
          ice: '#EFF6FF',
          border: '#DBEAFE',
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
