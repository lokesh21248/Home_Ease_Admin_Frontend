import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const PROXY_TARGET = env.VITE_PROXY_TARGET || process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8080'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target: PROXY_TARGET,
          changeOrigin: true,
          secure: false,
          timeout: 30000,
          proxyTimeout: 30000,
          configure: (proxy) => {
            proxy.on('error', (err) => {
              console.warn('[Vite Proxy]', err.message)
            })
          },
        },
        '/upload': {
          target: PROXY_TARGET,
          changeOrigin: true,
          secure: false,
          timeout: 30000,
          proxyTimeout: 30000,
          configure: (proxy) => {
            proxy.on('error', (err) => {
              console.warn('[Vite Proxy Upload]', err.message)
            })
          },
        },
        '/ws': {
          target: PROXY_TARGET,
          changeOrigin: true,
          ws: true,
          secure: false,
          configure: (proxy) => {
            proxy.on('error', (err) => {
              console.warn('[Vite Proxy WS]', err.message)
            })
          },
        },
      },
    },
  }
})
