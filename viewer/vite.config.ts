import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** Puts the demo rolls into the page, for one file that opens without a server. */
function pack(folder: string): Plugin {
  return {
    name: 'pack-rolls',
    enforce: 'post',
    transformIndexHtml(html) {
      if (!existsSync(join(folder, 'index.json')))
        throw new Error(`There are no rolls in ${folder}. Make them with: python -m darkroom excerpt …`)
      const parts = readdirSync(folder).map((name) => {
        const data = readFileSync(join(folder, name))
        const text = name.endsWith('.json') ? data.toString('utf8').replaceAll('<', '\\u003c') : data.toString('base64')
        return `<script type="text/plain" id="rolls/${name}">${text}</script>`
      })
      return html.replace('</body>', () => `${parts.join('\n')}\n</body>`)
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'one' ? [viteSingleFile(), pack(join(import.meta.dirname, 'public', 'rolls'))] : [])],
  publicDir: mode === 'one' ? false : 'public',
  build: {
    outDir: mode === 'one' ? 'dist-one' : 'dist',
    target: 'es2022',
    assetsInlineLimit: mode === 'one' ? 100_000_000 : 4096,
    chunkSizeWarningLimit: 1500,
  },
  server: { proxy: { '/api': 'http://127.0.0.1:8017' } },
  preview: { proxy: {} },
}))
