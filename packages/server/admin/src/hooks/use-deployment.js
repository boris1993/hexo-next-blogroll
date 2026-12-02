'use strict';

import { useCallback, useEffect, useRef, useState } from 'react';
import { request, settings, webhooks } from '../api/client.js';

const loadConfig = {
  enabled: async () => Boolean((await request(settings)).webhooksEnabled),
  targets: () => request(webhooks),
};

export function useDeployment() {
  const [config, setConfig] = useState({});
  const [outcome, setOutcome] = useState(null);
  const [pending, setPending] = useState(false);
  const needsOffer = useRef(false);
  const [busy, setBusy] = useState(false);
  const revision = useRef({ enabled: 0, targets: 0 });

  const refresh = useCallback(async (sections = Object.keys(loadConfig)) => {
    await Promise.all(sections.map(async section => {
      const version = ++revision.current[section];
      setConfig(current => ({ ...current, [section]: { data: current[section]?.data, loading: true } }));
      let result;
      try {
        result = { data: await loadConfig[section]() };
      } catch {
        result = { failed: true };
      }
      if (revision.current[section] === version) {
        setConfig(current => ({ ...current, [section]: result }));
      }
    }));
  }, []);

  useEffect(() => {
    refresh();
    return () => { revision.current.enabled++; revision.current.targets++; };
  }, [refresh]);

  const { enabled = {}, targets = {} } = config;
  const available = !enabled.loading && !targets.loading && Boolean(enabled.data && targets.data?.length);
  useEffect(() => {
    if (!needsOffer.current || enabled.loading || targets.loading || enabled.data === undefined || !targets.data) return;
    needsOffer.current = false;
    if (available) setPending(true);
  }, [enabled, targets, available]);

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
      if (error.code === 'WEBHOOKS_DISABLED' || error.code === 'NO_WEBHOOKS') setConfig({});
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
    enabled, targets, refresh, offer, deploy, busy, toast, dismiss, available,
  };
}
