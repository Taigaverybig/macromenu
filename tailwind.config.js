/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Bebas Neue"', '"Impact"', 'sans-serif'],
      },
      colors: {
        brand: {
          red: '#E8001D',
          yellow: '#FFC107',
          dark: '#1a1a1a',
          card: '#2a2a2a',
        },
      },
      boxShadow: {
        card: '0 4px 20px rgba(0,0,0,0.5)',
        'card-hover': '0 8px 32px rgba(0,0,0,0.7)',
      },
    },
  },
  plugins: [],
}
