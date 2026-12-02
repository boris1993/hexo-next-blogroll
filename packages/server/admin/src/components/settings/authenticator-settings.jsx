'use strict';

import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, Panel, Tag, VStack } from 'rsuite';
import { request, totp } from '../../api/client.js';
import { Feedback, onForm, Submit, TotpField } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';
import { useSettingsRequest } from '../../hooks/use-settings-request.js';
import { SettingsLoadError, SettingsPlaceholder } from './settings-placeholder.jsx';

const recoveryPath = totp + '/recovery-code';
const loadStatus = () => request(totp);
const loadReplacement = () => request(recoveryPath);

export function AuthenticatorSettings() {
  const { t } = useTranslation();
  const status = useSettingsRequest(loadStatus);
  const action = useAction();
  const [updatedEnabled, setEnabled] = useState(null);
  const [flow, setFlow] = useState(null);
  const [updatedCode, setCode] = useState();
  const [disabling, setDisabling] = useState(false);
  const enabled = updatedEnabled ?? status.data?.totpEnabled;
  const showReplacement = enabled === true && updatedEnabled === null && window.location.hash === '#replacement-code';
  const recovery = useSettingsRequest(loadReplacement, showReplacement);
  const replacement = showReplacement && recovery.data?.recoveryCode;
  const code = updatedCode === undefined ? replacement : updatedCode;

  useEffect(() => {
    if (replacement) document.getElementById('replacement-code')?.scrollIntoView();
  }, [replacement]);

  async function readCode(method) {
    const result = await request(recoveryPath, method, method === 'POST' ? {} : undefined);
    setCode(result.recoveryCode);
  }

  return <Panel as="section" bordered id="authenticator">
    <HStack justify="space-between" wrap mb="0.75rem">
      <h2>{t('authenticator')}</h2>
      {status.data && <Tag>{enabled ? t('enabled') : t('disabled')}</Tag>}
    </HStack>
    {status.error ? <SettingsLoadError {...status} /> : !status.data && <SettingsPlaceholder />}
    {status.data && !enabled && !flow && <Button id="setup-totp" disabled={action.busy} onClick={() => action.run(async () => {
      setFlow(await request(totp + '/setup', 'POST', {}));
    })}>{t('setup')}</Button>}
    {flow && <form id="confirm-totp" method="post" onSubmit={onForm(({ totpCode }) => action.run(async () => {
      const { recoveryCode } = await request(totp + '/confirm', 'POST', { flowId: flow.flowId, totpCode });
      setEnabled(true);
      setCode(recoveryCode);
      setFlow(null);
    }))}>
      <p>{t('setupHint')}</p>
      <div className="field">
        <QRCodeSVG value={flow.otpauthUri} size={192} level="M" marginSize={4} title={t('setupQrCode')}
          style={{ maxWidth: '100%', height: 'auto' }} />
        <label htmlFor="totp-secret">{t('secret')}</label>
        <output id="totp-secret" className="secret">{new URL(flow.otpauthUri).searchParams.get('secret')}</output>
      </div>
      <TotpField />
      <HStack wrap><Submit busy={action.busy}>{t('confirm')}</Submit>
        <Button appearance="subtle" disabled={action.busy} onClick={() => setFlow(null)}>{t('cancel')}</Button></HStack>
    </form>}
    {enabled && <>
      <VStack id="replacement-code" className="recovery" mb="1rem">
        <h3>{t('recoveryCode')}</h3>
        <>{code && <>
          <p>{replacement ? t('rotated') : t('recoveryHint')}</p>
          <output aria-label={t('recoveryCode')} id="recovery-code" className="secret">{code}</output>
        </>}</>
        {showReplacement && !recovery.data
          ? (recovery.error ? <SettingsLoadError {...recovery} /> : <SettingsPlaceholder rows={1} />)
          : <Button id="recovery-action" disabled={action.busy}
            onClick={() => action.run(() => readCode(code ? 'POST' : 'GET'))}>{code ? t('replaceCode') : t('viewCode')}</Button>}
      </VStack>
      {disabling
        ? <form id="disable-totp" method="post" onSubmit={onForm(({ totpCode }) => action.run(async () => {
          await request(totp + '/disable', 'POST', { totpCode });
          setEnabled(false);
          setDisabling(false);
          setCode(null);
        }))}>
          <TotpField autoFocus />
          <HStack wrap><Submit busy={action.busy}>{t('disable')}</Submit>
            <Button appearance="subtle" disabled={action.busy} onClick={() => setDisabling(false)}>{t('cancel')}</Button></HStack>
        </form>
        : <Button id="begin-disable-totp" disabled={action.busy} onClick={() => setDisabling(true)}>{t('disable')}</Button>}
    </>}
    <Feedback message={action.message} />
  </Panel>;
}
