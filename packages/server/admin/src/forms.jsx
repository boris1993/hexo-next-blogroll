'use strict';

import React, { useState } from 'react';
import { Button, Input } from 'rsuite';

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  async function run(action) {
    setMessage(null);
    setBusy(true);
    try {
      const success = await action();
      if (success) setMessage({ key: success, success: true });
    } catch (error) {
      setMessage({ key: error.code });
    } finally {
      setBusy(false);
    }
  }

  return { busy, message, run };
}

export function Feedback({ message, t }) {
  if (!message) return null;
  return <p role={message.success ? 'status' : 'alert'} className={message.success ? 'success' : 'error'}>
    {t[message.key] || t.requestError}
  </p>;
}

export function Field({ name, id = name, label, hint, ...props }) {
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <Input id={id} name={name} required aria-describedby={hint ? id + '-hint' : undefined} {...props} />
    {hint && <small id={id + '-hint'}>{hint}</small>}
  </div>;
}

export const newPasswordRules = {
  autoComplete: 'new-password',
  pattern: '[\\s\\S]{6,128}',
  passwordrules: 'minlength: 6; maxlength: 128;',
};

export function TotpField({ t, ...props }) {
  return <Field name="totpCode" label={t.totpCode} hint={t.codeHint} autoComplete="one-time-code"
    inputMode="numeric" pattern="[0-9]{6}" maxLength={6} {...props} />;
}

export function Submit({ children, busy }) {
  return <Button appearance="primary" type="submit" loading={busy}>{children}</Button>;
}

export function onForm(action) {
  return event => {
    event.preventDefault();
    const form = event.currentTarget;
    action(Object.fromEntries(new FormData(form)), form);
  };
}
