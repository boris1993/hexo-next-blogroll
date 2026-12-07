import { sidebar } from 'vuepress-theme-hope';

export const zhSidebar = sidebar([
  {
    text: '开始使用',
    prefix: '/guide/',
    children: ['getting-started.md', 'connect.md'],
  },
  {
    text: '部署服务',
    prefix: '/guide/deploy/',
    children: ['vercel.md', 'cloudflare.md', 'docker.md', 'node.md'],
  },
  {
    text: '日常管理',
    prefix: '/guide/',
    children: ['manage.md', 'publish.md', 'account.md'],
  },
  '/guide/troubleshooting.md',
]);
