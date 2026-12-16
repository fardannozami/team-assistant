import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Naya with dummy data and no API: `bun run dev:mock` (see mock/README.md). The app's code is
// unchanged; mock/install.ts answers its requests to /__mock in the browser.

process.env.VITE_API_URL = '/__mock'

const SIGN_IN_PAGE = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Masuk · Naya (mock)</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/mock/sign-in.ts"></script>
  </body>
</html>`

function nayaMock(): Plugin {
  return {
    name: 'naya-mock',
    apply: 'serve',
    // Before the app's own script, so its first request is already answered by the mock.
    transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'module', src: '/mock/install.ts' }, injectTo: 'head' }],
    configureServer(server) {
      // "Masuk dengan Google" goes here in mock mode: pick who to be instead.
      server.middlewares.use('/__mock/auth/google', (_request, response) => {
        response.setHeader('content-type', 'text/html; charset=utf-8')
        response.end(SIGN_IN_PAGE)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), nayaMock()],
  server: { port: 3001 },
})
