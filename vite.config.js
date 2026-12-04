import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const PROXY_TARGET = process.env.VITE_PROXY_TARGET || 'https://3-108-55-219.sslip.io'

// https://vite.dev/config/
export default defineConfig({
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
    },
  },
})
