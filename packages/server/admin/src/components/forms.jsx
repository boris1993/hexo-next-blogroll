'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Message, Text } from 'rsuite';

export function Feedback({ message }) {
  const { t } = useTranslation();
  if (!message) return null;
  return <Message type={message.success ? 'success' : 'error'} role={message.success ? 'status' : 'alert'} my={12}>
    {t([message.key ?? 'requestError', 'requestError'])}
  </Message>;
}

export function Field({ name, id = name, label, hint, ...props }) {
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <Input id={id} name={name} required aria-describedby={hint ? id + '-hint' : undefined} {...props} />
    {hint && <Text as="small" size="sm" muted id={id + '-hint'}>{hint}</Text>}
  </div>;
}

export const newPasswordRules = {
  autoComplete: 'new-password',
  pattern: '[\\s\\S]{6,128}',
  passwordrules: 'minlength: 6; maxlength: 128;',
};

export function TotpField(props) {
  const { t } = useTranslation();
  return <Field name="totpCode" label={t('totpCode')} hint={t('codeHint')} autoComplete="one-time-code"
    inputMode="numeric" pattern="[0-9]{6}" maxLength={6} {...props} />;
}

export function Submit({ children, busy, block, disabled }) {
  return <Button appearance="primary" type="submit" loading={busy} block={block} disabled={disabled}>{children}</Button>;
}

export function onForm(action) {
  return event => {
    event.preventDefault();
    const form = event.currentTarget;
    action(Object.fromEntries(new FormData(form)), form);
  };
}
