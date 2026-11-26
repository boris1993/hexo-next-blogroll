'use strict';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from 'rsuite';
import { request, settings } from './api.js';
import { Feedback, Field, onForm, Submit, useAction } from './forms.jsx';

const webhooks = '/api/admin/v1/webhooks';

export function useDeployment() {
  const [config, setConfig] = useState(null);
  const [failed, setFailed] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [pending, setPending] = useState(false);
  const needsOffer = useRef(false);
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++revision.current;
    try {
      const [account, targets] = await Promise.all([request(settings), request(webhooks)]);
      if (revision.current !== version) return;
      const current = { enabled: account.webhooksEnabled, targets };
      setConfig(current);
      setFailed(false);
      if (needsOffer.current) {
        needsOffer.current = false;
        if (current.enabled && current.targets.length) setPending(true);
      }
    } catch {
      if (revision.current === version) {
        setFailed(true);
      }
    }
  }, []);

  useEffect(() => {
    refresh();
    return () => { revision.current++; };
  }, [refresh]);

  function offer() {
    needsOffer.current = true;
    refresh();
  }

  async function deploy(retry = false) {
    if (!retry) setPending(false);
    setOutcome(null);
    setBusy(true);
    try {
      const { results } = await request('/api/admin/v1/deploy', 'POST', {});
      const failures = results.filter(target => !target.ok);
      setOutcome(failures.length ? { kind: 'retry', failures } : { kind: 'success' });
    } catch (error) {
      setOutcome({ kind: 'retry', message: error.code || 'requestError' });
      if (error.code === 'WEBHOOKS_DISABLED' || error.code === 'NO_WEBHOOKS') setConfig(null);
      refresh();
    } finally {
      setBusy(false);
    }
  }

  const toast = pending && outcome?.kind !== 'retry'
    ? { kind: 'confirm', previousSuccess: outcome?.kind === 'success' }
    : outcome;
  function dismiss() {
    if (toast?.kind === 'confirm') setPending(false);
    setOutcome(null);
  }
  return {
    config, failed, refresh, offer, deploy, busy, toast, dismiss,
    available: !failed && !!(config?.enabled && config.targets.length),
  };
}

export function DeploymentToast({ deployment, t }) {
  const { toast, available, busy, deploy, dismiss } = deployment;
  if (!toast) return null;
  const retry = toast.kind === 'retry';
  return <aside id="deployment-toast" className="deployment-toast" aria-label={t.deployment} aria-live="polite">
    <div className="section-heading">
      <h2>{retry ? t.deployFailed : toast.kind === 'confirm' ? t.confirmDeploy : t.deploySuccess}</h2>
      <Button id="dismiss-deploy" appearance="subtle" aria-label={t.dismiss}
        onClick={dismiss}>×</Button>
    </div>
    {toast.previousSuccess && <p className="success">{t.deploySuccess}</p>}
    {toast.message && <p>{t[toast.message] || t.requestError}</p>}
    {toast.failures && <ul>{toast.failures.map(target => <li key={target.id}>
      <strong>{target.name}</strong>{' (#' + target.id + ') · '}{target.code === 'HTTP_ERROR'
        ? t.HTTP_ERROR.replace('{status}', target.httpStatus) : t[target.code]}
    </li>)}</ul>}
    {toast.kind !== 'success' && <Button id={retry ? 'retry-deploy' : 'confirm-deploy'} appearance="primary"
      disabled={!available} loading={busy} onClick={() => deploy(retry)}>{retry ? t.retryAll : t.deployNow}</Button>}
  </aside>;
}

export function WebhookSettings({ deployment, t }) {
  const { config, failed, refresh } = deployment;
  const action = useAction();
  const [editing, setEditing] = useState(null);

  function save({ name, url }, form) {
    return action.run(async () => {
      const data = { name };
      if (url || !editing) data.url = url;
      if (editing) await request(webhooks + '/' + editing.id, 'PATCH', data);
      else await request(webhooks, 'POST', data);
      form.elements.url.value = '';
      form.reset();
      setEditing(null);
      await refresh();
      return 'webhookSaved';
    });
  }

  return <section className="card" id="webhook-settings">
    <h2>{t.webhooks}</h2>
    {failed ? <><p role="alert">{t.webhookLoadFailed}</p><Button onClick={refresh}>{t.retry}</Button></>
      : !config ? <p role="status">{t.loading}</p> : <>
        <label className="webhook-switch"><input id="webhooks-enabled" type="checkbox" checked={config.enabled} disabled={action.busy}
          onChange={event => {
            const enabled = event.target.checked;
            action.run(async () => {
              await request(settings + '/webhooks', 'PATCH', { webhooksEnabled: enabled });
              await refresh();
            });
          }} />{t.webhooksEnabled}</label>
        {config.enabled && !config.targets.length && <p id="webhook-warning" role="status">{t.noTargets}</p>}
        {config.targets.length > 0 && <ul className="webhook-list">{config.targets.map(target => <li key={target.id}>
          <div><strong>{target.name}</strong><small>{target.hostname}</small></div>
          <Button id={'edit-webhook-' + target.id} disabled={action.busy} onClick={() => setEditing(target)}>{t.edit}</Button>
          <Button id={'remove-webhook-' + target.id} appearance="subtle" disabled={action.busy} onClick={() => action.run(async () => {
            await request(webhooks + '/' + target.id, 'DELETE');
            await refresh();
            if (editing?.id === target.id) setEditing(null);
            return 'webhookRemoved';
          })}>{t.remove}</Button>
        </li>)}</ul>}
        <form key={editing?.id || 'new'} id="webhook-form" method="post" onSubmit={onForm(save)}>
          <h3>{editing ? t.editWebhook : t.addWebhook}</h3>
          <Field id="webhook-name" name="name" label={t.webhookName} defaultValue={editing?.name || ''} autoComplete="off" />
          <Field id="webhook-url" name="url" label={t.webhookUrl} type="url" required={!editing}
            hint={editing ? t.keepUrl : undefined} autoComplete="off" spellCheck={false} />
          <div className="actions"><Submit busy={action.busy}>{editing ? t.save : t.addWebhook}</Submit>
            {editing && <Button appearance="subtle" disabled={action.busy} onClick={() => setEditing(null)}>{t.cancel}</Button>}
          </div>
        </form>
        <Feedback message={action.message} t={t} />
      </>}
  </section>;
}
