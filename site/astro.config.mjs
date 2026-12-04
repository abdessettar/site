// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { unified } from '@astrojs/markdown-remark';
import rehypeBearIds from './src/lib/rehype-bear-ids.mjs';

export default defineConfig({
  site: 'https://abdessettar.xyz',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'auto' },
  compressHTML: true,
  integrations: [
    mdx(),
    sitemap({ filter: (page) => !/\/(404|og|search)\//.test(page) }),
  ],
  markdown: {
    processor: unified({ rehypePlugins: [rehypeBearIds] }),
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
  },
  image: { responsiveStyles: true, layout: 'constrained' },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
});
