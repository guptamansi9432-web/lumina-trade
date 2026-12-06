import type { Config } from 'tailwindcss'
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: { extend: { colors: { brand: { DEFAULT: '#4c0bb0', soft: '#e9e1f5', ink: '#1a1625' } } } },
} satisfies Config
