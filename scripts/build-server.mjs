import { build } from 'esbuild';

await build({
  entryPoints: ['server.ts'],
  outfile: 'build/server.cjs',
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  bundle: true,
  external: ['vite'],
  define: { 'process.env.NODE_ENV': '"production"' },
});
