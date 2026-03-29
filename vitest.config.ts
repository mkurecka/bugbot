import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globals: true,
    environment: 'node',
  },
  resolve: {
    // Vite resolves .js imports to .ts files automatically in TypeScript projects
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
  },
});
