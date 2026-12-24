import { readFile } from 'node:fs/promises';
import { dts } from 'rolldown-plugin-dts';
import { defineConfig, type Plugin } from 'vite';

/** Published as `blaster-react/styles.css`: copied as written, with its notes on theming. */
const stylesheet: Plugin = {
  name: 'blaster-stylesheet',
  async generateBundle() {
    const source = await readFile(new URL('src/react/styles/blaster.css', import.meta.url), 'utf8');
    this.emitFile({ type: 'asset', fileName: 'styles.css', source });
  },
};

export default defineConfig({
  // One declaration file per entry, with no extensionless imports for Node to stumble on.
  plugins: [dts({ tsconfig: 'tsconfig.build.json' }), stylesheet],
  // The generated declarations are TypeScript files too, and must reach the bundler untouched. The
  // list replaces Vite's default, which is JavaScript.
  oxc: { exclude: [/\.js$/, /\.d\.[cm]?ts$/] },
  build: {
    lib: {
      entry: { index: 'src/react/index.ts', core: 'src/core/public.ts' },
      formats: ['es'],
    },
    rolldownOptions: {
      external: /^(react|react-dom|html-to-image)(\/|$)/,
    },
  },
});
