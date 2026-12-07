import { sidebar } from 'vuepress-theme-hope';

export const enSidebar = sidebar([
  {
    text: 'Get started',
    prefix: '/en/guide/',
    children: ['getting-started.md', 'connect.md'],
  },
  {
    text: 'Deploy the service',
    prefix: '/en/guide/deploy/',
    children: ['vercel.md', 'cloudflare.md', 'docker.md', 'node.md'],
  },
  {
    text: 'Manage your blogroll',
    prefix: '/en/guide/',
    children: ['manage.md', 'publish.md', 'account.md'],
  },
  '/en/guide/troubleshooting.md',
]);
