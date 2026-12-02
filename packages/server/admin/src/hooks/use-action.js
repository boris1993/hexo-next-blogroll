'use strict';

import { useState } from 'react';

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

  return { busy, message, run, clearMessage: () => setMessage(null) };
}
