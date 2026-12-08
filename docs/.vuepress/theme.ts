import { hopeTheme } from 'vuepress-theme-hope';

import { enNavbar, zhNavbar } from './navbar/index.js';
import { enSidebar, zhSidebar } from './sidebar/index.js';

export default hopeTheme({
  repo: 'boris1993/hexo-next-blogroll',
  docsDir: 'docs',
  docsBranch: 'master',
  plugins: {
    catalog: false,
    backToTop: false,
    // https://github.com/vuepress-theme-hope/vuepress-theme-hope/issues/5530
    activeHeaderLinks: false,
    redirect: {
      autoLocale: true,
      defaultLocale: '/zh/',
      switchLocale: false,
      localeConfig: {
        '/zh/': ['zh', 'zh-CN', 'zh-Hans', 'zh-Hans-CN', 'zh-SG', 'zh-TW', 'zh-Hant', 'zh-HK', 'zh-MO'],
        '/en/': ['en', 'en-US', 'en-GB', 'en-AU', 'en-CA', 'en-IE', 'en-IN', 'en-NZ', 'en-SG', 'en-ZA'],
      },
    },
  },
  locales: {
    '/zh/': {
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
