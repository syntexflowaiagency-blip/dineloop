import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // React 19 compiler-only lint rules from eslint-config-next v16 conflict with Next 15 localStorage/effect hydration patterns.
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
    },
  },
  {
    ignores: ['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**', '.freebuff/**', 'data/**', 'docs/**', 'public/**', 'supabase/**'],
  },
];

export default eslintConfig;
