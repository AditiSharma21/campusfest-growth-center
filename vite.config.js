import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { handleChat, providerStatus } from './llmProxy.js';

// Serves /api/chat during `npm run dev` / `npm run preview` with the same handler Vercel uses.
function apiDevServer(env) {
  const mw = async (req, res, next) => {
    if (!req.url.startsWith('/api/chat')) return next();
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET') { res.end(JSON.stringify(providerStatus(env))); return; }
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      try {
        const out = await handleChat(JSON.parse(raw || '{}'), env);
        res.statusCode = out.status; res.end(JSON.stringify(out.json));
      } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })); }
    });
  };
  return { name: 'api-dev-server', configureServer(s) { s.middlewares.use(mw); }, configurePreviewServer(s) { s.middlewares.use(mw); } };
}

export default defineConfig(({ mode }) => {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') };
  return { plugins: [react(), apiDevServer(env)], publicDir: false, build: { chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 } };
});
