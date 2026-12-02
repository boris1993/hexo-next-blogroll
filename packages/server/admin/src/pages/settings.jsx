'use strict';

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, VStack, VisuallyHidden } from 'rsuite';
import { request, settings } from '../api/client.js';
import { Feedback } from '../components/forms.jsx';
import { PasswordSettings } from '../components/settings/password-settings.jsx';
import { BuildSecretSettings } from '../components/settings/build-secret-settings.jsx';
import { AuthenticatorSettings } from '../components/settings/authenticator-settings.jsx';
import { PasskeySettings } from '../components/settings/passkey-settings.jsx';

export function Settings({ children }) {
  const { t } = useTranslation();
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

  return <main className="content">
    <VisuallyHidden as="h1">{t('account')}</VisuallyHidden>
    {error ? <><Feedback message={error} /><Button onClick={() => setAttempt(attempt + 1)}>{t('retry')}</Button></>
      : data ? <VStack align="stretch" spacing="1rem">
        <BuildSecretSettings />
        <PasswordSettings username={data.account.username} />
        <AuthenticatorSettings initialEnabled={data.account.totpEnabled} replacement={data.replacement} />
        <PasskeySettings initialKeys={data.keys} />
        {children}
      </VStack> : <p role="status">{t('loading')}</p>}
  </main>;
}
