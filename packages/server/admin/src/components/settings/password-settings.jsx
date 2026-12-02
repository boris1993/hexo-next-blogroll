'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Panel } from 'rsuite';
import { request, session, settings } from '../../api/client.js';
import { Feedback, Field, newPasswordRules, onForm, Submit } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';
import { useSettingsRequest } from '../../hooks/use-settings-request.js';
import { useSettingsToast } from '../../hooks/use-settings-toast.jsx';

const loadSession = () => request(session);

export function PasswordSettings() {
  const { t } = useTranslation();
  const { data } = useSettingsRequest(loadSession);
  const action = useAction();
  const showSuccess = useSettingsToast();
  return <Panel as="section" bordered>
    <h2>{t('changePassword')}</h2>
    <form id="password-form" method="post" onSubmit={onForm((values, form) => action.run(async () => {
      const { currentPassword, newPassword } = values;
      await request(settings + '/password', 'PATCH', { currentPassword, newPassword });
      form.reset();
      showSuccess('passwordChanged');
    }))}>
      <input type="text" name="username" autoComplete="username" value={data?.username ?? ''} readOnly hidden />
      <Field name="currentPassword" type="password" label={t('currentPassword')} autoComplete="current-password" />
      <Field name="newPassword" type="password" label={t('newPassword')} {...newPasswordRules} hint={t('passwordHint')} title={t('passwordHint')} />
      <Feedback message={action.message} />
      <Submit busy={action.busy}>{t('changePassword')}</Submit>
    </form>
  </Panel>;
}
