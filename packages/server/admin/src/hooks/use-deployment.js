'use strict';

import { useCallback, useEffect, useRef, useState } from 'react';
import { request, settings, webhooks } from '../api/client.js';

export function useDeployment() {
  const [config, setConfig] = useState(null);
  const [failed, setFailed] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [pending, setPending] = useState(false);
  const needsOffer = useRef(false);
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++revision.current;
    try {
      const [account, targets] = await Promise.all([request(settings), request(webhooks)]);
      if (revision.current !== version) return;
      const current = { enabled: account.webhooksEnabled, targets };
      setConfig(current);
      setFailed(false);
      if (needsOffer.current) {
        needsOffer.current = false;
        if (current.enabled && current.targets.length) setPending(true);
      }
    } catch {
      if (revision.current === version) {
        setFailed(true);
      }
    }
  }, []);

  useEffect(() => {
    refresh();
    return () => { revision.current++; };
  }, [refresh]);

  function offer() {
    needsOffer.current = true;
    refresh();
  }

  async function deploy(retry = false) {
    if (!retry) setPending(false);
    setOutcome(null);
    setBusy(true);
    try {
      const { results } = await request('/api/admin/v1/deploy', 'POST', {});
      const failures = results.filter(target => !target.ok);
      setOutcome(failures.length ? { kind: 'retry', failures } : { kind: 'success' });
    } catch (error) {
      setOutcome({ kind: 'retry', message: error.code || 'requestError' });
      if (error.code === 'WEBHOOKS_DISABLED' || error.code === 'NO_WEBHOOKS') setConfig(null);
      refresh();
    } finally {
      setBusy(false);
    }
  }

  const toast = pending && outcome?.kind !== 'retry'
    ? { kind: 'confirm', previousSuccess: outcome?.kind === 'success' }
    : outcome;
  function dismiss() {
    if (toast?.kind === 'confirm') setPending(false);
    setOutcome(null);
  }
  return {
    config, failed, refresh, offer, deploy, busy, toast, dismiss,
    available: !failed && !!(config?.enabled && config.targets.length),
  };
}
