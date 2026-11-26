'use strict';

import React, { useEffect, useState } from 'react';
import { Button } from 'rsuite';
import { passkey, request, settings } from './api.js';
import { Feedback, Field, newPasswordRules, onForm, Submit, TotpField, useAction } from './forms.jsx';

function PasswordSettings({ t, username }) {
  const action = useAction();
  return <section className="card">
    <h2>{t.changePassword}</h2>
    <form id="password-form" method="post" onSubmit={onForm((values, form) => action.run(async () => {
      const { currentPassword, newPassword } = values;
      await request(settings + '/password', 'PATCH', { currentPassword, newPassword });
      form.reset();
      return 'passwordChanged';
    }))}>
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <Field name="currentPassword" type="password" label={t.currentPassword} autoComplete="current-password" />
      <Field name="newPassword" type="password" label={t.newPassword} {...newPasswordRules} hint={t.passwordHint} title={t.passwordHint} />
      <Feedback message={action.message} t={t} />
      <Submit busy={action.busy}>{t.changePassword}</Submit>
    </form>
  </section>;
}

function BuildSecretSettings({ t }) {
  const action = useAction();
  const [secret, setSecret] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const path = settings + '/build-secret';

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      return 'copied';
    } catch {
      throw Object.assign(new Error(), { code: 'copyManually' });
    }
  }

  return <section className="card" id="build-secret-settings">
    <h2>{t.buildSecret}</h2>
    <p>{t.buildSecretHint}</p>
    {secret && <output id="build-secret" className="secret" aria-label={t.buildSecret}>{secret}</output>}
    <div className="actions">
      <Button id="show-secret" disabled={action.busy} onClick={() => action.run(async () => {
        setSecret(secret ? null : (await request(path)).secret);
      })}>{secret ? t.hide : t.show}</Button>
      <Button id="copy-secret" disabled={!secret || action.busy} onClick={() => action.run(copy)}>{t.copy}</Button>
      <Button id="reset-secret" disabled={action.busy || confirming} onClick={() => setConfirming(true)}>{t.reset}</Button>
    </div>
    {confirming && <div className="reset-confirmation">
      <p id="reset-warning">{t.resetWarning}</p>
      <div className="actions">
        <Button id="confirm-reset" aria-describedby="reset-warning" disabled={action.busy} onClick={() => action.run(async () => {
          const result = await request(path + '/reset', 'POST', {});
          setSecret(result.secret);
          setConfirming(false);
          return 'secretReset';
        })}>{t.confirmReset}</Button>
        <Button id="cancel-reset" disabled={action.busy} onClick={() => setConfirming(false)}>{t.cancel}</Button>
      </div>
    </div>}
    <Feedback message={action.message} t={t} />
  </section>;
}

function AuthenticatorSettings({ t, initialEnabled, replacement }) {
  const action = useAction();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [flow, setFlow] = useState(null);
  const [code, setCode] = useState(replacement);
  const [disabling, setDisabling] = useState(false);
  const path = settings + '/totp/';

  async function readCode(method) {
    const result = await request(path + 'recovery-code', method, method === 'POST' ? {} : undefined);
    setCode(result.recoveryCode);
  }

  return <section className="card" id="authenticator">
    <div className="section-heading"><h2>{t.authenticator}</h2><span className="state">{enabled ? t.enabled : t.disabled}</span></div>
    {!enabled && !flow && <Button id="setup-totp" disabled={action.busy} onClick={() => action.run(async () => {
      setFlow(await request(path + 'setup', 'POST', {}));
    })}>{t.setup}</Button>}
    {flow && <form id="confirm-totp" method="post" onSubmit={onForm(({ totpCode }) => action.run(async () => {
      const { recoveryCode } = await request(path + 'confirm', 'POST', { flowId: flow.flowId, totpCode });
      setEnabled(true);
      setCode(recoveryCode);
      setFlow(null);
    }))}>
      <p>{t.setupHint}</p>
      <div className="field"><label htmlFor="totp-secret">{t.secret}</label>
        <output id="totp-secret" className="secret">{new URL(flow.otpauthUri).searchParams.get('secret')}</output>
      </div>
      <TotpField t={t} />
      <div className="actions"><Submit busy={action.busy}>{t.confirm}</Submit>
        <Button appearance="subtle" disabled={action.busy} onClick={() => setFlow(null)}>{t.cancel}</Button></div>
    </form>}
    {enabled && <>
      <div id="replacement-code" className="recovery">
        <h3>{t.recoveryCode}</h3>
        {code && <>
          <p>{replacement ? t.rotated : t.recoveryHint}</p>
          <output aria-label={t.recoveryCode} id="recovery-code" className="secret">{code}</output>
        </>}
        <Button id="recovery-action" disabled={action.busy}
          onClick={() => action.run(() => readCode(code ? 'POST' : 'GET'))}>{code ? t.replaceCode : t.viewCode}</Button>
      </div>
      {disabling
        ? <form id="disable-totp" method="post" onSubmit={onForm(({ totpCode }) => action.run(async () => {
          await request(path + 'disable', 'POST', { totpCode });
          setEnabled(false);
          setDisabling(false);
          setCode(null);
        }))}>
          <TotpField t={t} autoFocus />
          <div className="actions"><Submit busy={action.busy}>{t.disable}</Submit>
            <Button appearance="subtle" disabled={action.busy} onClick={() => setDisabling(false)}>{t.cancel}</Button></div>
        </form>
        : <Button id="begin-disable-totp" disabled={action.busy} onClick={() => setDisabling(true)}>{t.disable}</Button>}
    </>}
    <Feedback message={action.message} t={t} />
  </section>;
}

function PasskeySettings({ t, initialKeys }) {
  const [keys, setKeys] = useState(initialKeys);
  const action = useAction();

  return <section className="card">
    <h2>{t.passkeys}</h2>
    {keys.length ? <ul className="passkeys">
      {keys.map(key => <li key={key.id}><span>{key.name}</span>
        <Button appearance="subtle" aria-label={t.remove + ' ' + key.name} disabled={action.busy}
          onClick={() => action.run(async () => {
            await request(settings + '/passkeys/' + key.id, 'DELETE');
            setKeys(current => current.filter(item => item.id !== key.id));
          })}>{t.remove}</Button>
      </li>)}
    </ul> : <p>{t.noPasskeys}</p>}
    <form id="passkey-form" method="post" onSubmit={onForm(({ name }, form) => action.run(async () => {
      const key = await passkey(name);
      setKeys(current => [...current, key]);
      form.reset();
    }))}>
      <Field name="name" label={t.passkeyName} autoComplete="off" />
      <Feedback message={action.message} t={t} />
      <Submit busy={action.busy}>{t.addPasskey}</Submit>
    </form>
  </section>;
}

export function Settings({ t, children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const [account, keys] = await Promise.all([request(settings), request(settings + '/passkeys')]);
      let replacement = null;
      if (account.totpEnabled && window.location.hash === '#replacement-code') {
        const result = await request(settings + '/totp/recovery-code');
        replacement = result.recoveryCode;
      }
      if (active) setData({ account, keys, replacement });
    }
    setError(null);
    load().catch(reason => { if (active) setError({ key: reason.code }); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (data?.replacement) document.getElementById('replacement-code')?.scrollIntoView();
  }, [data]);

  return <main className="content"><h1>{t.account}</h1>
    {error ? <><Feedback message={error} t={t} /><Button onClick={() => setAttempt(attempt + 1)}>{t.retry}</Button></>
      : data ? <>
        <BuildSecretSettings t={t} />
        <PasswordSettings t={t} username={data.account.username} />
        <AuthenticatorSettings t={t} initialEnabled={data.account.totpEnabled} replacement={data.replacement} />
        <PasskeySettings t={t} initialKeys={data.keys} />
        {children}
      </> : <p role="status">{t.loading}</p>}
  </main>;
}
