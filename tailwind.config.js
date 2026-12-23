/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['"Source Serif 4"', 'ui-serif', 'Georgia', 'serif'],
      },
      colors: {
        // Warm "paper" neutrals + an ink-blue accent for an academic feel.
        paper: '#FAFAF7',
        ink: {
          50: '#EEF3FB',
          100: '#DCE6F6',
          200: '#B6CAEC',
          300: '#86A6DD',
          400: '#5680C9',
          500: '#3563B0',
          600: '#264D92',
          700: '#1F3D74',
          800: '#1A3360',
          900: '#14264A',
          950: '#0D1932',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(20, 38, 74, 0.04), 0 4px 16px rgba(20, 38, 74, 0.06)',
        'card-hover': '0 6px 18px rgba(20, 38, 74, 0.09), 0 12px 28px rgba(20, 38, 74, 0.06)',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.96) translateY(6px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 240ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-up': 'fade-up 380ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'scale-in': 'scale-in 240ms cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};
