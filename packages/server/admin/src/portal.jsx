'use strict';

import React, { useEffect, useState } from 'react';
import { Button, CustomProvider } from 'rsuite';
import { request } from './api.js';
import { Feedback, useAction } from './forms.jsx';
import { initialLanguage, languages, messages, preference } from './locale.js';
import { Settings } from './settings.jsx';
import { SignIn } from './sign-in.jsx';

export function Portal() {
  const [language, setLanguage] = useState(initialLanguage);
  const [theme, setTheme] = useState(() => preference('theme') === 'dark' ? 'dark' : 'light');
  const path = window.location.pathname.replace(/\/$/, '');
  const register = path === '/admin/register';
  const settingsPage = path === '/admin/settings';
  const signedIn = !register && path !== '/admin/login';
  const t = messages(language);
  const title = signedIn ? (settingsPage ? t.account : t.home) : (register ? t.register : t.login);
  const logout = useAction();

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = theme;
    document.title = title + ' · Blogroll';
  }, [language, theme, title]);

  return <CustomProvider theme={theme}>
    <header className="topbar"><div className="bar-inner">
      <div className="brand"><span aria-hidden="true" className="brand-icon" />Blogroll <span className="brand-caption">{t.admin}</span></div>
      <div className="preferences">
        <label htmlFor="theme">{t.theme}
          <select id="theme" value={theme} onChange={event => {
            setTheme(event.target.value);
            preference('theme', event.target.value);
          }}><option value="light">{t.light}</option><option value="dark">{t.dark}</option></select>
        </label>
        <label htmlFor="language">{t.language}
          <select id="language" value={language} onChange={event => {
            setLanguage(event.target.value);
            preference('language', event.target.value);
          }}>{Object.entries(languages).map(([value, name]) => <option key={value} value={value} lang={value}>{name}</option>)}</select>
        </label>
      </div>
    </div></header>
    {signedIn ? <>
      <nav className="nav"><div className="bar-inner">
        <a href="/admin" aria-current={!settingsPage ? 'page' : undefined}>{t.home}</a>
        <a href="/admin/settings" aria-current={settingsPage ? 'page' : undefined}>{t.account}</a>
        <Button id="logout" appearance="subtle" disabled={logout.busy} onClick={() => logout.run(async () => {
          await request('/api/v1/logout', 'POST');
          window.location.replace('/admin/login');
        })}>{t.logout}</Button>
      </div></nav>
      <Feedback message={logout.message} t={t} />
      {settingsPage ? <Settings t={t} /> : <main className="content">
        <h1>{t.home}</h1><section className="card"><h2>{t.account}</h2><p>{t.accountDescription}</p>
          <Button as="a" href="/admin/settings" appearance="ghost">{t.manageAccount}</Button></section>
      </main>}
    </> : <SignIn t={t} register={register} />}
  </CustomProvider>;
}
