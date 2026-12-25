import { cpSync, createReadStream, existsSync } from 'node:fs'
import { join, normalize, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const ENGINE_DIR = resolve('node_modules/@8thwall/engine-binary/dist')

/**
 * Serves the 8th Wall engine from our own site, exactly as Niantic Spatial
 * ships it (its licence does not allow a modified copy).
 */
function eighthWallEngine(): Plugin {
  let outDir = 'dist'
  return {
    name: 'eighth-wall-engine',
    configResolved(config) {
      outDir = config.build.outDir
    },
    configureServer(server) {
      server.middlewares.use('/external/xr', (req, res, next) => {
        const file = join(ENGINE_DIR, normalize(decodeURIComponent((req.url ?? '/').split('?')[0])))
        if (!file.startsWith(ENGINE_DIR + '/') || !existsSync(file)) return next()
        if (file.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript')
        createReadStream(file).pipe(res)
      })
    },
    closeBundle() {
      cpSync(ENGINE_DIR, join(outDir, 'external/xr'), { recursive: true })
    },
  }
}

export default defineConfig({
  // Relative paths, so the build works under any GitHub Pages address.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  plugins: [eighthWallEngine()],
})
