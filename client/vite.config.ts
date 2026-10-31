import babel from '@rolldown/plugin-babel'
import biomePlugin from 'vite-plugin-biome';
import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from "path"

export default defineConfig({
  plugins: [
    tailwindcss(),
    biomePlugin({
      mode: 'check',
      files: './src',
      applyFixes: true,
      hotUpdateMode: 'changed',
    }),
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true
      },
      '/dev': {
        target: 'http://localhost:8080',
        changeOrigin: true
      }
    }
  }
})
