import { defineConfig, type Plugin } from 'vite'

// The server sends a content security policy too. Building one into the page keeps the promise
// "this page talks to our server and nobody else" even if the files are hosted some other way.
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
  ],
}

const server = process.env.MAP_SERVER ?? 'http://localhost:8080'
const proxy = { '/api': server, '/map': server }

export default defineConfig({
  plugins: [contentSecurityPolicy],
  // themes/ is next to this folder.
  server: { proxy, fs: { allow: ['.', '../themes'] } },
  preview: { proxy },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1200 },
})
