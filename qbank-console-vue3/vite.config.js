import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The preview host is tied to this sandbox and port, not the entire provider domain.
const id = process.env.E2B_SANDBOX_ID || ''
const portArg = process.argv.find(x => x.startsWith('--port='))?.split('=')[1] || (process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '')
const devPort = /^\d+$/.test(portArg) ? Number(portArg) : 5173
const previewHost = /^[a-z0-9-]+$/i.test(id) ? [`${devPort}-${id}.e2b.app`] : []

export default defineConfig({
  plugins: [vue()],
  server: {
    host: true,
    port: devPort,
    // Other trusted development hosts require an explicit environment entry.
    allowedHosts: [...previewHost, ...(process.env.QBANK_DEV_ALLOWED_HOSTS || '').split(',').map(x => x.trim()).filter(Boolean)],
    strictPort: true,
    cors: false,
    // Khi VITE_API_BASE_URL=/api/web (tương đối) thì proxy sang Spring Boot local,
    // tránh CORS lúc dev. Khi dùng URL tuyệt đối (mặc định) thì không cần proxy.
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    host: true,
    port: devPort,
    strictPort: true,
    allowedHosts: [...previewHost, ...(process.env.QBANK_DEV_ALLOWED_HOSTS || '').split(',').map(x => x.trim()).filter(Boolean)],
  },
})
