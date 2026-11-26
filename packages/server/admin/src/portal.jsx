'use strict';

import React, { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSun as regularFaSun } from '@fortawesome/free-regular-svg-icons';
import { faCheck, faLanguage, faMoon as solidFaMoon } from '@fortawesome/free-solid-svg-icons';
import { Button, CustomProvider, Dropdown, Toggle, VisuallyHidden } from 'rsuite';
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
        <Dropdown id="language" appearance="subtle" aria-label={t.language} title={<FontAwesomeIcon icon={faLanguage} aria-hidden="true" />}
          noCaret placement="bottomEnd" activeKey={language} onSelect={value => {
            setLanguage(value);
            preference('language', value);
          }}>
          {Object.entries(languages).map(([value, name]) => <Dropdown.Item key={value} eventKey={value}
            lang={value} aria-current={value === language || undefined} aria-checked={undefined}
            icon={<FontAwesomeIcon icon={faCheck} aria-hidden="true" style={{ visibility: value === language ? 'visible' : 'hidden' }} />}>
            {name}
          </Dropdown.Item>)}
        </Dropdown>
        <Toggle id="theme" label={<VisuallyHidden>{t.darkMode}</VisuallyHidden>} color="blue"
          checked={theme === 'dark'} checkedChildren={<FontAwesomeIcon icon={solidFaMoon} aria-hidden="true" />}
          unCheckedChildren={<FontAwesomeIcon icon={regularFaSun} aria-hidden="true" />}
          onChange={checked => {
            const value = checked ? 'dark' : 'light';
            setTheme(value);
            preference('theme', value);
          }} />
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
