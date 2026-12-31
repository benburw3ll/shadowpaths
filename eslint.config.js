// Lint for the whole repo. The rules that matter here are the walls between the halves: the app
// never imports the Worker's code, the Worker never imports the app's, and what both need lives
// in src/shared/.
import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

/** Outside calls go through `fetch`, which the test setup can refuse. Nothing opens its own socket. */
const noRawSockets = {
  group: ['node:http', 'node:https', 'node:http2', 'node:net', 'node:tls', 'node:dgram', 'http', 'https', 'http2', 'net', 'tls', 'dgram'],
  message: 'Call outside services with fetch, behind a seam. Tests refuse fetch to any outside host.',
}

export default tseslint.config(
  {
    ignores: ['dist/', '.dev-home/', '.wrangler/', '.claude/', 'coverage/', 'test-results/', 'playwright-report/', 'node_modules/'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Other checkouts of this repo can sit under .claude/worktrees/, each with its own copy of
    // this file. Say which root is this one's, so the parser never has to choose between them.
    languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-empty-object-type': ['error', { allowInterfaces: 'with-single-extends' }],
      eqeqeq: ['error', 'always'],
    },
  },
  {
    // The repo's own guards and config files run in Node.
    files: ['scripts/**/*.mjs', '*.config.{js,ts}', 'cli/**/*.ts', 'tests/**/*.ts', 'fixtures/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['cli/**/*.ts', 'fixtures/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [noRawSockets] }],
    },
  },
  {
    // The app: the browser.
    files: ['src/app/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      'no-console': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/worker/**', '**/cli/**'], message: "The app never imports the Worker's or the CLI's code. Share through src/shared/." },
            { group: ['node:*'], message: 'The app runs in the browser.' },
          ],
        },
      ],
    },
  },
  {
    // The Worker: the Workers runtime.
    files: ['src/worker/**/*.ts'],
    languageOptions: { globals: globals.serviceworker },
    rules: {
      // Log lines hold ids, counts and times only: write them with logLine (src/worker/lib/log.ts).
      'no-console': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [{ group: ['**/app/**', '**/cli/**'], message: "The Worker never imports the app's or the CLI's code. Share through src/shared/." }, noRawSockets],
        },
      ],
    },
  },
  {
    files: ['src/worker/lib/log.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    // Shared code runs in the browser, the Worker and Node: it uses none of their own APIs.
    files: ['src/shared/**/*.ts'],
    rules: {
      'no-console': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/app/**', '**/worker/**', '**/cli/**'], message: 'Shared code imports nothing from the app, the Worker or the CLI.' },
            { group: ['node:*', 'cloudflare:*'], message: 'Shared code runs in the browser, the Worker and Node.' },
          ],
        },
      ],
    },
  },
)
