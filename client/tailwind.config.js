/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#0B0F19',
          900: '#101626',
          850: '#141B2D',
          800: '#1A233A',
        },
        accent: {
          purple: '#7B2CFF',
          purpleHover: '#8F4BFF',
          blue: '#2563EB',
          blueHover: '#3B82F6',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 28px rgba(123, 44, 255, 0.35)',
        blueGlow: '0 0 24px rgba(37, 99, 235, 0.3)',
      },
    },
  },
  plugins: [],
};
