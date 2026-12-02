'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { VStack, VisuallyHidden } from 'rsuite';
import { PasswordSettings } from '../components/settings/password-settings.jsx';
import { BuildSecretSettings } from '../components/settings/build-secret-settings.jsx';
import { AuthenticatorSettings } from '../components/settings/authenticator-settings.jsx';
import { PasskeySettings } from '../components/settings/passkey-settings.jsx';

export function Settings({ children }) {
  const { t } = useTranslation();

  return <main className="content">
    <VisuallyHidden as="h1">{t('account')}</VisuallyHidden>
    <VStack align="stretch" spacing="1rem">
      <BuildSecretSettings />
      <PasswordSettings />
      <AuthenticatorSettings />
      <PasskeySettings />
      {children}
    </VStack>
  </main>;
}
