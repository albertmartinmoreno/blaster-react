import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: { index: 'src/react/index.ts', core: 'src/core/index.ts' },
      formats: ['es'],
    },
  },
});
