'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from 'rsuite';

export function DeploymentToast({ deployment }) {
  const { t } = useTranslation();
  const { toast, available, busy, deploy, dismiss } = deployment;
  if (!toast) return null;
  const retry = toast.kind === 'retry';
  return <aside id="deployment-toast" className="deployment-toast" aria-label={t('deployment')} aria-live="polite">
    <div className="section-heading">
      <h2>{retry ? t('deployFailed') : toast.kind === 'confirm' ? t('confirmDeploy') : t('deploySuccess')}</h2>
      <Button id="dismiss-deploy" appearance="subtle" aria-label={t('dismiss')}
        onClick={dismiss}>×</Button>
    </div>
    {toast.previousSuccess && <p className="success">{t('deploySuccess')}</p>}
    {toast.message && <p>{t([toast.message, 'requestError'])}</p>}
    {toast.failures && <ul>{toast.failures.map(target => <li key={target.id}>
      <strong>{target.name}</strong>{' (#' + target.id + ') · '}{target.code === 'HTTP_ERROR'
        ? t('HTTP_ERROR', { status: target.httpStatus }) : t(target.code)}
    </li>)}</ul>}
    {toast.kind !== 'success' && <Button id={retry ? 'retry-deploy' : 'confirm-deploy'} appearance="primary"
      disabled={!available} loading={busy} onClick={() => deploy(retry)}>{retry ? t('retryAll') : t('deployNow')}</Button>}
  </aside>;
}
