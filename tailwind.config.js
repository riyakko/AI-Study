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
        'card-hover': '0 4px 12px rgba(20, 38, 74, 0.08), 0 8px 24px rgba(20, 38, 74, 0.06)',
      },
    },
  },
  plugins: [],
};
