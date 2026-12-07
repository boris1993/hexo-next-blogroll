import { fileURLToPath } from 'node:url';

import { defineUserConfig } from 'vuepress';

import theme from './theme.js';

const base = process.env.DOCS_BASE_PATH || '/';

export default defineUserConfig({
  base,
  public: fileURLToPath(new URL('./static/', import.meta.url)),
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }]],
  locales: {
    '/zh/': {
      lang: 'zh-CN',
      title: 'Hexo NexT 友情链接',
      description: '让访客提交友情链接，在后台审核，并在下次构建博客时发布。',
    },
    '/en/': {
      lang: 'en-US',
      title: 'Hexo NexT Blogroll',
      description: 'Accept, review, and publish link exchange requests on your NexT blog.',
    },
  },
  theme,
});
