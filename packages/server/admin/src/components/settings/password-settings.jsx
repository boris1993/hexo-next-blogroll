'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Panel } from 'rsuite';
import { request, settings } from '../../api/client.js';
import { Feedback, Field, newPasswordRules, onForm, Submit } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';

export function PasswordSettings({ username }) {
  const { t } = useTranslation();
  const action = useAction();
  return <Panel as="section" bordered>
    <h2>{t('changePassword')}</h2>
    <form id="password-form" method="post" onSubmit={onForm((values, form) => action.run(async () => {
      const { currentPassword, newPassword } = values;
      await request(settings + '/password', 'PATCH', { currentPassword, newPassword });
      form.reset();
      return 'passwordChanged';
    }))}>
      <input type="text" name="username" autoComplete="username" value={username ?? ''} readOnly hidden />
      <Field name="currentPassword" type="password" label={t('currentPassword')} autoComplete="current-password" />
      <Field name="newPassword" type="password" label={t('newPassword')} {...newPasswordRules} hint={t('passwordHint')} title={t('passwordHint')} />
      <Feedback message={action.message} />
      <Submit busy={action.busy}>{t('changePassword')}</Submit>
    </form>
  </Panel>;
}
