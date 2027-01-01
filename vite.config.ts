import { Buffer } from 'node:buffer';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Geliştirmede `api/*.ts` Vercel fonksiyonlarını Vite sunucusu içinde çalıştırır; böylece
 * `npm run dev` tek başına yeterlidir (`vercel dev` gerekmez). Üretimde bu eklenti kullanılmaz.
 */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/api\/([a-z-]+)(?:[/?]|$)/.exec(req.url ?? '');
        if (!m) return next();
        try {
          const mod = (await server.ssrLoadModule(`/api/${m[1]}.ts`)) as { default: { fetch(r: Request): Promise<Response> } };
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const method = req.method ?? 'GET';
          const request = new Request(new URL(req.url ?? '/', 'http://localhost'), {
            method,
            headers,
            body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks),
          });
          const response = await mod.default.fetch(request);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // DATABASE_URL gibi sunucu değişkenleri .env.local'dan yalnızca Node sürecine alınır (istemciye gömülmez).
  for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), ''))) process.env[k] ??= v;
  return {
    plugins: [react(), tailwindcss(), devApi()],
    // Aynı ağdaki cihazlardan (ör. telefon) erişim için tüm ağ arayüzlerinde dinle.
    server: { host: true },
  };
});
