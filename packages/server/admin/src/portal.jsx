'use strict';

import React, { useEffect, useState } from 'react';
import { Button, CustomProvider } from 'rsuite';
import { DeploymentToast, useDeployment, WebhookSettings } from './deployment.jsx';
import { request } from './api.js';
import { Feedback, useAction } from './forms.jsx';
import { initialLanguage, languages, messages, preference } from './locale.js';
import { Sites } from './sites.jsx';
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
  const title = signedIn ? (settingsPage ? t.account : t.sites) : (register ? t.register : t.login);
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
    {signedIn ? <AdminPanel settingsPage={settingsPage} language={language} t={t} /> : <SignIn t={t} register={register} />}
  </CustomProvider>;
}

function AdminPanel({ settingsPage, language, t }) {
  const deployment = useDeployment();
  const logout = useAction();

  function navigate(event) {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const path = event.currentTarget.pathname;
    if (path === window.location.pathname) return;
    window.history.pushState(null, '', path);
    window.dispatchEvent(new window.PopStateEvent('popstate'));
    window.scrollTo(0, 0);
  }

  const deploymentToast = <DeploymentToast deployment={deployment} t={t} />;
  return <>
    <nav className="nav"><div className="bar-inner">
      <a href="/admin" onClick={navigate} aria-current={!settingsPage ? 'page' : undefined}>{t.sites}</a>
      <a href="/admin/settings" onClick={navigate} aria-current={settingsPage ? 'page' : undefined}>{t.account}</a>
      <Button id="deploy-now" disabled={!deployment.available || deployment.busy} onClick={() => deployment.deploy()}>{t.deployNow}</Button>
      <Button id="logout" appearance="subtle" disabled={logout.busy} onClick={() => logout.run(async () => {
        await request('/api/v1/logout', 'POST');
        deployment.dismiss();
        window.location.replace('/admin/login');
      })}>{t.logout}</Button>
    </div></nav>
    <Feedback message={logout.message} t={t} />
    {settingsPage ? <>
      <Settings t={t}><WebhookSettings deployment={deployment} t={t} /></Settings>
      <div className="toast-stack">{deploymentToast}</div>
    </> : <Sites t={t} language={language} onPublishedChange={deployment.offer}>{deploymentToast}</Sites>}
  </>;
}
