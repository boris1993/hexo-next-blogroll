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
      title: 'Hexo NexT 友情链接插件',
      description: '告别手动维护友链列表，从申请到发布全流程自动化。',
    },
    '/en/': {
      lang: 'en-US',
      title: 'Hexo NexT Blogroll Plugin',
      description: 'Turn manual linkgrid editing into an effortless review-and-publish workflow.',
    },
  },
  theme,
});
