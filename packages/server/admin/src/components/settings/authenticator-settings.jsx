'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Panel, Tag } from 'rsuite';
import { request, settings } from '../../api/client.js';
import { Feedback, onForm, Submit, TotpField } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';

export function AuthenticatorSettings({ initialEnabled, replacement }) {
  const { t } = useTranslation();
  const action = useAction();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [flow, setFlow] = useState(null);
  const [code, setCode] = useState(replacement);
  const [disabling, setDisabling] = useState(false);
  const path = settings + '/totp/';

  async function readCode(method) {
    const result = await request(path + 'recovery-code', method, method === 'POST' ? {} : undefined);
    setCode(result.recoveryCode);
  }

  return <Panel as="section" bordered id="authenticator">
    <div className="section-heading"><h2>{t('authenticator')}</h2><Tag>{enabled ? t('enabled') : t('disabled')}</Tag></div>
    {!enabled && !flow && <Button id="setup-totp" disabled={action.busy} onClick={() => action.run(async () => {
      setFlow(await request(path + 'setup', 'POST', {}));
    })}>{t('setup')}</Button>}
    {flow && <form id="confirm-totp" method="post" onSubmit={onForm(({ totpCode }) => action.run(async () => {
      const { recoveryCode } = await request(path + 'confirm', 'POST', { flowId: flow.flowId, totpCode });
      setEnabled(true);
      setCode(recoveryCode);
      setFlow(null);
    }))}>
      <p>{t('setupHint')}</p>
      <div className="field"><label htmlFor="totp-secret">{t('secret')}</label>
        <output id="totp-secret" className="secret">{new URL(flow.otpauthUri).searchParams.get('secret')}</output>
      </div>
      <TotpField />
      <div className="actions"><Submit busy={action.busy}>{t('confirm')}</Submit>
        <Button appearance="subtle" disabled={action.busy} onClick={() => setFlow(null)}>{t('cancel')}</Button></div>
    </form>}
    {enabled && <>
      <div id="replacement-code" className="recovery">
        <h3>{t('recoveryCode')}</h3>
        {code && <>
          <p>{replacement ? t('rotated') : t('recoveryHint')}</p>
          <output aria-label={t('recoveryCode')} id="recovery-code" className="secret">{code}</output>
        </>}
        <Button id="recovery-action" disabled={action.busy}
          onClick={() => action.run(() => readCode(code ? 'POST' : 'GET'))}>{code ? t('replaceCode') : t('viewCode')}</Button>
      </div>
      {disabling
        ? <form id="disable-totp" method="post" onSubmit={onForm(({ totpCode }) => action.run(async () => {
          await request(path + 'disable', 'POST', { totpCode });
          setEnabled(false);
          setDisabling(false);
          setCode(null);
        }))}>
          <TotpField autoFocus />
          <div className="actions"><Submit busy={action.busy}>{t('disable')}</Submit>
            <Button appearance="subtle" disabled={action.busy} onClick={() => setDisabling(false)}>{t('cancel')}</Button></div>
        </form>
        : <Button id="begin-disable-totp" disabled={action.busy} onClick={() => setDisabling(true)}>{t('disable')}</Button>}
    </>}
    <Feedback message={action.message} />
  </Panel>;
}
