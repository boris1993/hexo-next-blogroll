import { navbar } from 'vuepress-theme-hope';

export const zhNavbar = navbar([
  { text: '快速上手', link: '/zh/guide/getting-started.md' },
  {
    text: '部署',
    prefix: '/zh/guide/deploy/',
    children: [
      { text: 'Vercel', link: 'vercel.md' },
      { text: 'Cloudflare Workers', link: 'cloudflare.md' },
      { text: 'Docker', link: 'docker.md' },
      { text: '本地 Node.js', link: 'node.md' },
    ],
  },
  { text: '管理友情链接', link: '/zh/guide/manage.md' },
  { text: '常见问题', link: '/zh/guide/troubleshooting.md' },
]);
