import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  cacheDir: path.resolve(__dirname, 'node_modules/.vitest'),
  plugins: [react()],
  resolve: {
    alias: [
      // 测试文件位于仓库 docs/ 下，需显式指向 app/node_modules
      { find: /^react$/, replacement: path.resolve(__dirname, 'node_modules/react') },
      { find: /^react\/jsx-runtime$/, replacement: path.resolve(__dirname, 'node_modules/react/jsx-runtime.js') },
      { find: /^react\/jsx-dev-runtime$/, replacement: path.resolve(__dirname, 'node_modules/react/jsx-dev-runtime.js') },
      { find: /^react-dom$/, replacement: path.resolve(__dirname, 'node_modules/react-dom') },
      { find: /^react-router-dom$/, replacement: path.resolve(__dirname, 'node_modules/react-router-dom') },
      { find: /^@testing-library\/react$/, replacement: path.resolve(__dirname, 'node_modules/@testing-library/react') },
      { find: /^@testing-library\/user-event$/, replacement: path.resolve(__dirname, 'node_modules/@testing-library/user-event') },
      { find: /^vitest$/, replacement: path.resolve(__dirname, 'node_modules/vitest/dist/index.js') },
      { find: /^@testing-library\/jest-dom\/vitest$/, replacement: path.resolve(__dirname, 'node_modules/@testing-library/jest-dom/vitest.js') },
      { find: '@', replacement: path.resolve(__dirname, './src') },
    ],
  },
  server: {
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
  test: {
    root: path.resolve(__dirname, '../docs/test/frontend'),
    environment: 'jsdom',
    globals: true,
    setupFiles: [path.resolve(__dirname, '../docs/test/frontend/setup.ts')],
    include: ['**/*.test.{ts,tsx}'],
    fsModuleCachePath: path.resolve(__dirname, 'node_modules/.vitest-cache'),
  },
})
