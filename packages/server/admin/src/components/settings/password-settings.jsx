'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Panel } from 'rsuite';
import { request, settings } from '../../api/client.js';
import { Feedback, Field, newPasswordRules, onForm, Submit } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';
import { SettingsLoadError, SettingsPlaceholder } from './settings-placeholder.jsx';

export function PasswordSettings({ account }) {
  const { t } = useTranslation();
  const action = useAction();
  return <Panel as="section" bordered>
    <h2>{t('changePassword')}</h2>
    {account.error ? <SettingsLoadError {...account} /> : !account.data && <SettingsPlaceholder rows={1} />}
    <form id="password-form" method="post" onSubmit={onForm((values, form) => action.run(async () => {
      if (!account.data) return;
      const { currentPassword, newPassword } = values;
      await request(settings + '/password', 'PATCH', { currentPassword, newPassword });
      form.reset();
      return 'passwordChanged';
    }))}>
      <input type="text" name="username" autoComplete="username" value={account.data?.username ?? ''} readOnly hidden />
      <Field name="currentPassword" type="password" label={t('currentPassword')} autoComplete="current-password" />
      <Field name="newPassword" type="password" label={t('newPassword')} {...newPasswordRules} hint={t('passwordHint')} title={t('passwordHint')} />
      <Feedback message={action.message} />
      <Submit busy={action.busy} disabled={!account.data}>{t('changePassword')}</Submit>
    </form>
  </Panel>;
}
