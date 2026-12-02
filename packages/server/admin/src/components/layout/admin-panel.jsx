'use strict';

import React from 'react';
import { Button, HStack, Nav } from 'rsuite';
import { useTranslation } from 'react-i18next';
import { DeploymentToast } from '../deployment-toast.jsx';
import { useDeployment } from '../../hooks/use-deployment.js';
import { WebhookSettings } from '../settings/webhook-settings.jsx';
import { request } from '../../api/client.js';
import { Feedback } from '../forms.jsx';
import { Sites } from '../../pages/sites.jsx';
import { Settings } from '../../pages/settings.jsx';
import { useAction } from '../../hooks/use-action.js';
import { PortalHeader } from './portal-header.jsx';

export function AdminPanel({ settingsPage, headerProps }) {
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

  const currentPage = settingsPage ? '/admin/settings' : '/admin';
  const deploymentToast = <DeploymentToast deployment={deployment} />;
  return <>
    <PortalHeader {...headerProps}>
      <Button id="logout" appearance="subtle" disabled={logout.busy} onClick={() => logout.run(async () => {
        await request('/api/v1/logout', 'POST');
        deployment.dismiss();
        window.location.replace('/admin/login');
      })}>{t('logout')}</Button>
    </PortalHeader>
    <div className="admin-nav">
      <HStack wrap>
        <Nav as="nav" aria-label={t('admin')} appearance="subtle" activeKey={currentPage}>
          {[['/admin', 'sites'], ['/admin/settings', 'account']].map(([href, label]) => (
            <Nav.Item key={href} as="a" href={href} eventKey={href} onClick={navigate}
              aria-current={currentPage === href ? 'page' : undefined} aria-selected={undefined}>{t(label)}</Nav.Item>
          ))}
        </Nav>
        <Button id="deploy-now" ml="auto" disabled={!deployment.available || deployment.busy}
          onClick={() => deployment.deploy()}>{t('deployNow')}</Button>
      </HStack>
      <Feedback message={logout.message} />
    </div>
    {settingsPage ? <>
      <Settings><WebhookSettings deployment={deployment} /></Settings>
      <div className="toast-stack" id="settings-toasts">{deploymentToast}</div>
    </> : <Sites onPublishedChange={deployment.offer}>{deploymentToast}</Sites>}
  </>;
}
