'use strict';

import React, { useEffect, useState } from 'react';
import { CustomProvider } from 'rsuite';
import { useTranslation } from 'react-i18next';
import { AdminPanel } from './admin-panel.jsx';
import { AdminLanguageProvider } from '../../context/admin-language-provider.jsx';
import { preference } from '../../i18n/locale.js';
import { PortalHeader } from './portal-header.jsx';
import { SignIn } from '../../pages/sign-in.jsx';

export function Portal() {
  return <AdminLanguageProvider><PortalContent /></AdminLanguageProvider>;
}

function PortalContent() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [theme, setTheme] = useState(() => preference('theme') === 'dark' ? 'dark' : 'light');
  const path = window.location.pathname.replace(/\/$/, '');
  const register = path === '/admin/register';
  const settingsPage = path === '/admin/settings';
  const signedIn = !register && path !== '/admin/login';
  const title = signedIn ? (settingsPage ? t('account') : t('sites')) : (register ? t('register') : t('login'));
  const [, setNavigation] = useState(0);
  useEffect(() => {
    const update = () => setNavigation(version => version + 1);
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = theme;
    document.title = title + ' · Blogroll';
  }, [language, theme, title]);

  const headerProps = {
    theme,
    onThemeChange(value) {
      setTheme(value);
      preference('theme', value);
    },
  };
  return <CustomProvider theme={theme}>
    {signedIn ? <AdminPanel settingsPage={settingsPage} headerProps={headerProps} /> : <>
      <PortalHeader {...headerProps} />
      <SignIn register={register} />
    </>}
  </CustomProvider>;
}
