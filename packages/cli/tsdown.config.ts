import { defineConfig } from 'tsdown'
import metadata from './package.json' with { type: 'json' }

export default defineConfig({
  entry: { cli: 'src/cli.ts' },
  define: { __SEEKAGENT_CLI_VERSION__: JSON.stringify(metadata.version) },
  external: [/^@seekagent\/sdk(?:\/|$)/, 'commander'],
  exports: false,
  outDir: 'dist',
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  dts: false,
  sourcemap: false,
  clean: true,
  fixedExtension: true,
  outExtensions: () => ({ js: '.js' }),
})
