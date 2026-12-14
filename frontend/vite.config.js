import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

function publicSiteSeo(siteOrigin) {
  let home;
  if (siteOrigin) {
    const url = new URL(siteOrigin);
    if (url.protocol !== 'https:' || url.href !== url.origin + '/') {
      throw new Error('HADES_PUBLIC_ORIGIN must be an HTTPS origin with no path, query, or fragment.');
    }
    home = url.href;
  }

  return {
    name: 'hades-public-site-seo',
    transformIndexHtml() {
      if (!home) return [];
      return [
        { tag: 'link', attrs: { rel: 'canonical', href: home } },
        { tag: 'meta', attrs: { property: 'og:url', content: home } },
        { tag: 'script', attrs: { type: 'application/ld+json' }, children: JSON.stringify({
          '@context': 'https://schema.org', '@type': 'WebSite', name: 'HADES', url: home,
        }) },
      ];
    },
    generateBundle() {
      this.emitFile({
        type: 'asset', fileName: 'robots.txt',
        source: 'User-agent: *\nDisallow: /api/\n' + (home ? 'Sitemap: ' + home + 'sitemap.xml\n' : ''),
      });
      if (home) this.emitFile({
        type: 'asset', fileName: 'sitemap.xml',
        source: '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' + home + '</loc></url></urlset>\n',
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, '..'), ['CORE_PORT', 'HADES_CORE_URL', 'HADES_PUBLIC_ORIGIN']);
  const corePort = env.CORE_PORT || 4100;
  const proxy = { '/api': env.HADES_CORE_URL || `http://127.0.0.1:${corePort}` };

  return {
    envDir: path.resolve(__dirname, '..'),
    plugins: [react(), publicSiteSeo(env.HADES_PUBLIC_ORIGIN)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: { port: 3000, proxy },
    preview: { proxy },
  };
});
