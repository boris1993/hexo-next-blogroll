'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Divider, Panel } from 'rsuite';
import { passkey, request } from '../api/client.js';
import { Feedback, Field, newPasswordRules, onForm, Submit, TotpField } from '../components/forms.jsx';
import { useAction } from '../hooks/use-action.js';

export function SignIn({ register }) {
  const { t } = useTranslation();
  const action = useAction();
  const [factor, setFactor] = useState(null);
  const title = register ? t('register') : t('login');

  async function submit(values) {
    if (register) {
      try {
        await request('/api/v1/register', 'POST', values);
      } catch (error) {
        if (error.code !== 'NOT_FOUND') throw error;
      }
      window.location.replace('/admin/login');
      return;
    }
    try {
      const result = await request('/api/v1/login', 'POST', { method: 'password', ...values });
      window.location.assign(result.recoveryCodeRotated ? '/admin/settings#replacement-code' : '/admin');
    } catch (error) {
      if (error.code !== 'SECOND_FACTOR_REQUIRED') throw error;
      setFactor('totpCode');
    }
  }

  return <main className="auth-layout"><Panel as="section" bordered className="auth-card">
    <h1>{title}</h1>
    <p className="intro">{register ? t('registerDescription') : t('loginDescription')}</p>
    <form id={register ? 'register-form' : 'login-form'} method="post"
      onSubmit={onForm(values => action.run(() => submit(values)))}>
      <Field name="username" label={t('username')} autoComplete="username" autoCapitalize="none" spellCheck={false} />
      <Field name="password" label={t('password')} type="password" {...(register ? newPasswordRules : { autoComplete: 'current-password' })}
        hint={register && t('passwordHint')} title={register ? t('passwordHint') : undefined} />
      {factor && <div className="second-factor">
        {factor === 'totpCode'
          ? <TotpField autoFocus />
          : <Field name="recoveryCode" label={t('recoveryCode')} autoComplete="off" spellCheck={false} autoFocus />}
        <Button appearance="link" type="button" onClick={() => setFactor(factor === 'totpCode' ? 'recoveryCode' : 'totpCode')}>
          {factor === 'totpCode' ? t('useRecovery') : t('useAuthenticator')}
        </Button>
      </div>}
      <Feedback message={action.message} />
      <Submit busy={action.busy}>{title}</Submit>
    </form>
    {!register && <>
      <Divider>{t('or')}</Divider>
      <Button id="passkey-login" block type="button" appearance="ghost" disabled={action.busy}
        onClick={() => action.run(async () => {
          await passkey();
          window.location.assign('/admin');
        })}>{t('passkeyLogin')}</Button>
    </>}
  </Panel></main>;
}
