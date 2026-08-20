import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'coverage/**',
    'next-env.d.ts',
    'supabase/.temp/**',
    // Deno, not Node: deployed on its own and typechecked by the Supabase CLI.
    'supabase/functions/**',
  ]),
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      // The service-role key must never be imported into a client component.
      // `src/lib/supabase/admin.ts` is server-only; this guards the boundary in
      // addition to the `server-only` package import.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/lib/supabase/admin', '@/lib/supabase/admin'],
              importNames: ['createAdminClient'],
              message:
                'The Supabase admin client is server-only. Import it from a Server Component, Server Action, or Route Handler only.',
            },
          ],
        },
      ],
    },
  },
  {
    // Server-side modules legitimately need the admin client.
    files: ['src/lib/**/*.ts', 'src/app/**/route.ts', 'tests/**/*.ts'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
]);

export default eslintConfig;
