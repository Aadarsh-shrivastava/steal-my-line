import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// API_PROXY=https://steal-my-line.onrender.com npm run dev  -> use the prod API locally
const target = process.env.API_PROXY || 'http://localhost:3000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target, changeOrigin: true } } },
})
