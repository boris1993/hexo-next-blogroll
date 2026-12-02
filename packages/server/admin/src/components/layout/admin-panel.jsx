'use strict';

import React from 'react';
import { Button, HStack } from 'rsuite';
import { useTranslation } from 'react-i18next';
import { DeploymentToast } from '../deployment-toast.jsx';
import { useDeployment } from '../../hooks/use-deployment.js';
import { WebhookSettings } from '../settings/webhook-settings.jsx';
import { request } from '../../api/client.js';
import { Feedback } from '../forms.jsx';
import { Sites } from '../../pages/sites.jsx';
import { Settings } from '../../pages/settings.jsx';
import { useAction } from '../../hooks/use-action.js';

export function AdminPanel({ settingsPage }) {
  const { t } = useTranslation();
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

  const deploymentToast = <DeploymentToast deployment={deployment} />;
  return <>
    <nav className="nav"><HStack className="bar-inner" wrap>
      <a href="/admin" onClick={navigate} aria-current={!settingsPage ? 'page' : undefined}>{t('sites')}</a>
      <a href="/admin/settings" onClick={navigate} aria-current={settingsPage ? 'page' : undefined}>{t('account')}</a>
      <Button id="deploy-now" disabled={!deployment.available || deployment.busy} onClick={() => deployment.deploy()}>{t('deployNow')}</Button>
      <Button id="logout" appearance="subtle" disabled={logout.busy} onClick={() => logout.run(async () => {
        await request('/api/v1/logout', 'POST');
        deployment.dismiss();
        window.location.replace('/admin/login');
      })}>{t('logout')}</Button>
    </HStack></nav>
    <Feedback message={logout.message} />
    {settingsPage ? <>
      <Settings><WebhookSettings deployment={deployment} /></Settings>
      <div className="toast-stack">{deploymentToast}</div>
    </> : <Sites onPublishedChange={deployment.offer}>{deploymentToast}</Sites>}
  </>;
}
