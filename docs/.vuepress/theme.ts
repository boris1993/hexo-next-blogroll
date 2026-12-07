import { hopeTheme } from 'vuepress-theme-hope';

import { enNavbar, zhNavbar } from './navbar/index.js';
import { enSidebar, zhSidebar } from './sidebar/index.js';

export default hopeTheme({
  repo: 'boris1993/hexo-next-blogroll',
  docsDir: 'docs',
  docsBranch: 'master',
  plugins: {
    catalog: false,
    redirect: false,
  },
  locales: {
    '/': {
      navbar: zhNavbar,
      sidebar: zhSidebar,
      navbarLocales: {
        langName: '简体中文',
      },
    },
    '/en/': {
      navbar: enNavbar,
      sidebar: enSidebar,
      navbarLocales: {
        langName: 'English',
      },
    },
  },
});
