import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        forest: 'rgb(var(--tf-primary) / <alpha-value>)',
        forestDark: 'rgb(var(--tf-primary-dark) / <alpha-value>)',
        forestText: 'rgb(var(--tf-primary-text) / <alpha-value>)',
        ivory: 'rgb(var(--tf-surface) / <alpha-value>)',
        surface: 'rgb(var(--tf-surface) / <alpha-value>)',
        card: 'rgb(var(--tf-card) / <alpha-value>)',
        sage: 'rgb(var(--tf-accent) / <alpha-value>)',
        accent: 'rgb(var(--tf-accent) / <alpha-value>)',
        amber: '#E9B872',
        ink: 'rgb(var(--tf-ink) / <alpha-value>)',
        clay: 'rgb(var(--tf-accent) / <alpha-value>)',
        terracotta: '#B85C48',
        muted: 'rgb(var(--tf-muted) / <alpha-value>)',
        line: 'rgb(var(--tf-line) / <alpha-value>)',
        success: '#27845A',
        warning: '#C68A31',
        danger: '#B85C48',
        kitchen: {
          bg: '#171B19',
          card: '#232927',
          text: '#F5F5F0',
          secondary: '#A7B0A9',
          new: '#D6A04A',
          preparing: '#4B9B81',
          ready: '#6CB88B',
          error: '#C96B5B',
        },
      },
      fontFamily: {
        sans: ['var(--font-manrope)', 'Manrope', 'system-ui', 'sans-serif'],
        serif: ['var(--font-fraunces)', 'Fraunces', 'Georgia', 'serif'],
        display: ['var(--font-fraunces)', 'Fraunces', 'Georgia', 'serif'],
      },
      borderRadius: {
        card: '14px',
        input: '10px',
      },
      boxShadow: {
        card: '0 1px 2px rgb(var(--tf-primary) / 0.05), 0 4px 12px rgb(var(--tf-primary) / 0.03)',
        elevated: '0 8px 24px -4px rgb(var(--tf-ink) / 0.08), 0 2px 6px rgb(var(--tf-ink) / 0.04)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up-sm': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-pop': {
          '0%': { transform: 'scale(0.96)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      animation: {
        'fade-in': 'fade-in 180ms ease-out',
        'slide-up-sm': 'slide-up-sm 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        'scale-pop': 'scale-pop 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        'pulse-soft': 'pulse-soft 2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
