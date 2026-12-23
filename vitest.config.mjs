import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Mirror the `@/` aliases from jsconfig.json (`@/db/*` is checked first), and compile JSX inside .js component files (Next.js allows it).
  resolve: {
    alias: [
      { find: /^@\/db\//, replacement: `${path.resolve(import.meta.dirname, 'db')}/` },
      { find: /^@\//, replacement: `${path.resolve(import.meta.dirname, 'src')}/` },
    ],
  },
  oxc: { lang: 'jsx', include: /\/src\/.*\.jsx?$/, exclude: [] },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.{js,jsx,ts,tsx}', 'scripts/**/*.test.{js,jsx,ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.{js,jsx,ts,tsx}', 'db/**/*.{js,jsx,ts,tsx}'],
      exclude: ['src/app/**/page.js', 'src/app/**/layout.js', 'src/components/**/svgs/**'],
      thresholds: {
        // Two whole points below the figures measured with every source file counted (see `include`), so that the
        // small differences between Node versions do not fail a run. Raise these as tests are added; never lower
        // them to get a pass.
        lines: 89,
        functions: 82,
        statements: 88,
        branches: 85,
      },
    },
  },
});
