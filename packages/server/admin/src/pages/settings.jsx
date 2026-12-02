'use strict';

import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { VStack, VisuallyHidden } from 'rsuite';
import { request, settings } from '../api/client.js';
import { PasswordSettings } from '../components/settings/password-settings.jsx';
import { BuildSecretSettings } from '../components/settings/build-secret-settings.jsx';
import { AuthenticatorSettings } from '../components/settings/authenticator-settings.jsx';
import { PasskeySettings } from '../components/settings/passkey-settings.jsx';
import { useSettingsRequest } from '../hooks/use-settings-request.js';

async function loadAccount() {
  const showReplacement = window.location.hash === '#replacement-code';
  const account = await request(settings);
  const replacement = account.totpEnabled && showReplacement
    ? (await request(settings + '/totp/recovery-code')).recoveryCode
    : null;
  return { ...account, replacement };
}

export function Settings({ children }) {
  const { t } = useTranslation();
  const account = useSettingsRequest(loadAccount);
  const replacement = account.data?.replacement;

  useEffect(() => {
    if (replacement) document.getElementById('replacement-code')?.scrollIntoView();
  }, [replacement]);

  return <main className="content">
    <VisuallyHidden as="h1">{t('account')}</VisuallyHidden>
    <VStack align="stretch" spacing="1rem">
      <BuildSecretSettings />
      <PasswordSettings username={account.data?.username} />
      <AuthenticatorSettings account={account} />
      <PasskeySettings />
      {children}
    </VStack>
  </main>;
}
