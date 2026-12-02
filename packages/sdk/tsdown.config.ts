import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: { index: 'src/index.ts', catalog: 'src/catalog.ts' },
  exports: false,
  outDir: 'dist',
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  dts: true,
  sourcemap: true,
  clean: true,
  fixedExtension: true,
  outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
  treeshake: true,
})
