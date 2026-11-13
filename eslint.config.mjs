import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'node_modules/**', 'next-env.d.ts', 'public/**', 'packages/**', 'emails/preview/**', 'infra/**', 'apps/**']),
  {
    rules: {
      // the database driver is imported in one place only
      'no-restricted-imports': ['error', { paths: [{ name: 'postgres', message: 'Use src/lib/db/repo.ts.' }] }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-eval': 'error', 'no-implied-eval': 'error', 'no-new-func': 'error'
    }
  },
  { files: ['tests/**', 'src/**/*.test.ts'], rules: { 'no-restricted-properties': ['error',
    { object: 'test', property: 'only', message: 'Remove .only before committing.' },
    { object: 'describe', property: 'only', message: 'Remove .only before committing.' }] } },
  { files: ['scripts/**', 'tests/**', 'emails/**', 'src/**/*.test.ts'], rules: { 'no-console': 'off', 'no-restricted-imports': 'off' } },
  { files: ['src/lib/db/repo.ts'], rules: { 'no-restricted-imports': 'off' } }
]);
