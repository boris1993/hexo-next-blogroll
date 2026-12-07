import { navbar } from 'vuepress-theme-hope';

export const zhNavbar = navbar([
  { text: '快速上手', link: '/guide/getting-started.md' },
  {
    text: '部署',
    prefix: '/guide/deploy/',
    children: [
      { text: 'Vercel', link: 'vercel.md' },
      { text: 'Cloudflare Workers', link: 'cloudflare.md' },
      { text: 'Docker', link: 'docker.md' },
      { text: '本地 Node.js', link: 'node.md' },
    ],
  },
  { text: '管理友情链接', link: '/guide/manage.md' },
  { text: '常见问题', link: '/guide/troubleshooting.md' },
]);
