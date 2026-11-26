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

export function Field({ name, label, hint, ...props }) {
  return <div className="field">
    <label htmlFor={name}>{label}</label>
    <Input id={name} name={name} required aria-describedby={hint ? name + '-hint' : undefined} {...props} />
    {hint && <small id={name + '-hint'}>{hint}</small>}
  </div>;
}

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
