import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function devHttps() {
  if (!process.env.HTTPS) return undefined
  const certPath = path.join(__dirname, '.dev-certs', 'cert.pem')
  const keyPath = path.join(__dirname, '.dev-certs', 'key.pem')
  if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) return undefined
  return {
    cert: fs.readFileSync(certPath, 'utf8'),
    key: fs.readFileSync(keyPath, 'utf8'),
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: true,
    https: devHttps(),
    proxy: {
      // Avoid mixed content when frontend is HTTPS: proxy /api to backend (HTTP on same machine)
      '/api': {
        target: 'http://localhost:3005',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      // WebSocket for real-time door updates
      '/ws': {
        target: 'http://localhost:3005',
        ws: true,
        configure: (proxy) => {
          proxy.on('error', (err, _req, _res) => {
            const msg = err.message ?? ''
            if (
              msg.includes('ended by the other party') ||
              msg.includes('writeAfterFIN') ||
              err.code === 'ECONNRESET' ||
              err.code === 'EPIPE'
            )
              return
            console.error('[vite] ws proxy error:', err.message)
          })
        },
      },
    },
  },
})
