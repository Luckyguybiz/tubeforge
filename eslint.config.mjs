import nextConfig from 'eslint-config-next';

const eslintConfig = [
  // Spread Next.js base config (includes React, Next, TypeScript plugins)
  ...nextConfig,

  // Custom rule overrides — scoped to TS files where the plugin is available
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },

  // General rule overrides. Scoped to the files the Next.js config covers: its plugins are registered
  // only there, and a rule for a file outside that set (ecosystem.config.cjs) stops ESLint with
  // "could not find plugin" before it lints anything.
  {
    files: ['**/*.{js,jsx,mjs,ts,tsx,mts,cts}'],
    rules: {
      '@next/next/no-img-element': 'off',
      // Disable React Compiler rules (experimental, causes false positives)
      // An error, not a warning: a hook after an early exit crashed the thumbnail editor on the live site
      // (found on 10 December 2026). The type check does not see it, only this rule does.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/preserve-manual-memoization': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
    },
  },

  // Ignore patterns
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      '.next-*/**',
      '.claude/**',
      '.climpire-worktrees/**',
      '**/._*',
      'out/**',
      'coverage/**',
      'prisma/generated/**',
            'public/ffmpeg/**',
    ],
  },
];

export default eslintConfig;
