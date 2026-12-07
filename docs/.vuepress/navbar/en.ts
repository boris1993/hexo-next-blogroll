import { navbar } from 'vuepress-theme-hope';

export const enNavbar = navbar([
  { text: 'Quick start', link: '/en/guide/getting-started.md' },
  {
    text: 'Deploy',
    prefix: '/en/guide/deploy/',
    children: [
      { text: 'Vercel', link: 'vercel.md' },
      { text: 'Cloudflare Workers', link: 'cloudflare.md' },
      { text: 'Docker', link: 'docker.md' },
      { text: 'Local Node.js', link: 'node.md' },
    ],
  },
  { text: 'Manage links', link: '/en/guide/manage.md' },
  { text: 'Troubleshooting', link: '/en/guide/troubleshooting.md' },
]);
