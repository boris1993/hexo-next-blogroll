'use strict';

import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, Input, InputGroup, Modal, Panel, Tag, VStack } from 'rsuite';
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
  const [codeVisible, setCodeVisible] = useState(false);
  const [readingCode, setReadingCode] = useState(false);
  const [disabling, setDisabling] = useState(false);
  const disableCodeInput = useRef(null);
  const enabled = updatedEnabled ?? status.data?.totpEnabled;
  const showReplacement = enabled === true && updatedEnabled === null && window.location.hash === '#replacement-code';
  const recovery = useSettingsRequest(loadReplacement, showReplacement);
  const needsReplacement = showReplacement && !recovery.data;
  const codeLoading = readingCode || (needsReplacement && !recovery.error);
  const replacement = showReplacement && recovery.data?.recoveryCode;
  const code = updatedCode === undefined ? replacement : updatedCode;

  useEffect(() => {
    if (replacement) document.getElementById('replacement-code')?.scrollIntoView();
  }, [replacement]);

  async function toggleCode() {
    if (codeVisible || code) {
      setCodeVisible(!codeVisible);
      return;
    }
    setReadingCode(true);
    try {
      await action.run(async () => {
        setCode((await request(recoveryPath)).recoveryCode);
        setCodeVisible(true);
      });
    } finally {
      setReadingCode(false);
    }
  }

  function cancelDisable() {
    action.clearMessage();
    setDisabling(false);
  }

  function disableAuthenticator({ totpCode }) {
    if (action.busy) return;
    return action.run(async () => {
      await request(totp + '/disable', 'POST', { totpCode });
      setEnabled(false);
      setDisabling(false);
      setCode(null);
      setCodeVisible(false);
    });
  }

  return <Panel as="section" bordered id="authenticator">
    <HStack justify="space-between" wrap mb="0.75rem">
      <h2>{t('authenticator')}</h2>
      {status.data && <Tag color={enabled ? 'green' : undefined}>{enabled ? t('enabled') : t('disabled')}</Tag>}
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
        <p id="recovery-hint">{t('recoveryHint')}</p>
        <>{replacement && updatedCode === undefined && <p id="recovery-rotated">{t('rotated')}</p>}</>
        <InputGroup>
          <Input id="recovery-code" type={codeVisible ? 'text' : 'password'} value={code || ''}
            placeholder={code ? undefined : '••••••••'} aria-label={t('recoveryCode')}
            aria-describedby="recovery-hint" autoComplete="off" readOnly />
          <InputGroup.Button id="toggle-recovery-code" type="button" disabled={action.busy || needsReplacement}
            loading={codeLoading} aria-busy={codeLoading} aria-controls="recovery-code" onClick={toggleCode}>
            {t(codeVisible ? 'hideCode' : 'viewCode')}
          </InputGroup.Button>
        </InputGroup>
        {needsReplacement && recovery.error && <SettingsLoadError {...recovery} />}
      </VStack>
      <HStack wrap>
        <Button id="begin-disable-totp" color="red" appearance="ghost" disabled={action.busy} onClick={() => {
          action.clearMessage();
          setDisabling(true);
        }}>{t('disable')}</Button>
        <Button id="replace-recovery-code" color="red" appearance="ghost"
          disabled={action.busy || disabling || needsReplacement} onClick={() => action.run(async () => {
            setCode((await request(recoveryPath, 'POST', {})).recoveryCode);
          })}>{t('replaceCode')}</Button>
      </HStack>
    </>}
    {disabling && <Modal open size="xs" backdrop="static" aria-describedby="totpCode-hint"
      onClose={action.busy ? undefined : cancelDisable} onEntered={() => disableCodeInput.current?.focus()}>
      <Modal.Header closeButton={false}><Modal.Title>{t('disable')}</Modal.Title></Modal.Header>
      <form id="disable-totp" method="post" onSubmit={onForm(disableAuthenticator)}>
        <Modal.Body>
          <TotpField ref={disableCodeInput} readOnly={action.busy} />
          <Feedback message={action.message} />
        </Modal.Body>
        <Modal.Footer>
          <Button type="button" disabled={action.busy} onClick={cancelDisable}>{t('cancel')}</Button>
          <Button type="submit" appearance="primary" color="red" disabled={action.busy} loading={action.busy}>{t('disable')}</Button>
        </Modal.Footer>
      </form>
    </Modal>}
    {!disabling && <Feedback message={action.message} />}
  </Panel>;
}
