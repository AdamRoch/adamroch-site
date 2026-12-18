import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

function hasPublishedWriting() {
  const dir = path.resolve('src/content/writing');
  if (!fs.existsSync(dir)) return false;
  return fs
    .readdirSync(dir, { recursive: true })
    .map((entry) => String(entry))
    .filter((file) => /\.(md|mdx)$/.test(file))
    .some((file) => {
      const fullPath = path.join(dir, file);
      if (!fs.statSync(fullPath).isFile()) return false;
      return !/^draft:\s*true\b/m.test(fs.readFileSync(fullPath, 'utf8'));
    });
}

export default defineConfig({
  site: 'https://adamroch.com',
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => hasPublishedWriting() || !page.endsWith('/writing/'),
    }),
  ],
  markdown: {
    shikiConfig: {
      theme: 'github-dark-high-contrast',
      wrap: false,
    },
  },
  vite: {
    build: {
      cssMinify: true,
    },
  },
});
