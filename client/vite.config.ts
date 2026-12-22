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
    // shared/scene/ finds three in the root's node_modules: use the client's copy for everything.
    dedupe: ['three'],
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // Plan logic the server uses too (see shared/README.md).
      "@shared": path.resolve(__dirname, "../shared"),
    },
  },
  server: {
    // Let tunnel URLs reach the dev server; Vite rejects unknown Host headers.
    // preview.allowedHosts defaults to this too.
    allowedHosts: ['.free.pinggy.net', '.run.pinggy-free.link'],
    // shared/ sits outside the client folder; let the dev server read it.
    fs: { allow: ['..'] },
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true
      },
      '/dev': {
        target: 'http://localhost:8080',
        changeOrigin: true
      },
      // The MCP endpoint and its OAuth server, so MCP clients can use this origin locally (it is
      // the issuer the server advertises when PUBLIC_URL is empty).
      '^/(mcp|authorize|token|register|revoke)(\\?|$)': {
        target: 'http://localhost:8080'
      },
      '/.well-known': {
        target: 'http://localhost:8080'
      }
    }
  }
})
