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
      },
      borderRadius: {
        card: '14px',
        input: '10px',
      },
      boxShadow: {
        card: '0 1px 2px rgb(var(--tf-primary) / 0.05)',
      },
    },
  },
  plugins: [],
};

export default config;
