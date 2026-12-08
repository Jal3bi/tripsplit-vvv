/** @type {import('tailwindcss').Config} */
const config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Fraunces"', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // Pure neutral charcoal greys for dark mode (zero blue tint)
        slate: {
          50: '#f8fafc',
          100: '#f1f5f9',
          200: '#e2e8f0',
          300: '#cbd5e1',
          400: '#9ca3af',
          500: '#71717a',
          600: '#52525b',
          700: '#363636',
          800: '#262626',
          900: '#1a1a1a',
          950: '#121212',
        },
        brand: {
          navy: '#1A2340',
          'navy-hover': '#26335c',
          'navy-deep': '#181C62',
          coral: '#FF5A5F',
          'coral-hover': '#e14b50',
          orange: '#FF821C',
          sky: '#1EA7FD',
          paper: '#FAF9F6',
        },
      },
    },
  },
  plugins: [],
};

export default config;
