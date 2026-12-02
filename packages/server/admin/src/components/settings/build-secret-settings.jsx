'use strict';

import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, Input, Message, Modal, Panel, useToaster } from 'rsuite';
import { request, settings } from '../../api/client.js';
import { Feedback } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';

export function BuildSecretSettings() {
  const { t } = useTranslation();
  const toaster = useToaster();
  const action = useAction();
  const [secret, setSecret] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const cancelButton = useRef(null);
  const path = settings + '/build-secret';

  async function copy() {
    const pendingSecret = secret ? null : request(path).then(result => result.secret);
    try {
      const clipboard = navigator.clipboard;
      if (pendingSecret && clipboard?.write && typeof ClipboardItem === 'function') {
        // Start the write in the click handler so Safari keeps the user gesture.
        const text = pendingSecret.then(value => new Blob([value], { type: 'text/plain' }));
        await Promise.all([text, clipboard.write([new ClipboardItem({ 'text/plain': text })])]);
      } else {
        const value = secret ?? await pendingSecret;
        await clipboard.writeText(value);
      }
    } catch {
      await pendingSecret;
      throw Object.assign(new Error(), { code: secret ? 'copyManually' : 'showAndCopyManually' });
    }
    toaster.push(<Message type="success" role="status">{t('copied')}</Message>, {
      placement: 'bottomEnd',
      container: () => document.getElementById('settings-toasts'),
    });
  }

  function cancelReset() {
    action.clearMessage();
    setConfirming(false);
  }

  function resetSecret() {
    return action.run(async () => {
      const result = await request(path + '/reset', 'POST', {});
      setSecret(result.secret);
      setConfirming(false);
      return 'secretReset';
    });
  }

  return <Panel as="section" bordered id="build-secret-settings">
    <h2>{t('buildSecret')}</h2>
    <p>{t('buildSecretHint')}</p>
    <HStack spacing="0.375rem">
      <Input id="build-secret" flex="1 1 0" minWidth={0} type={secret ? 'text' : 'password'} value={secret ?? ''}
        placeholder={secret ? undefined : '••••••••'} aria-label={t('buildSecret')} autoComplete="off" readOnly />
      <Button id="copy-secret" shrink={0} disabled={action.busy} onClick={() => action.run(copy)}>{t('copy')}</Button>
      <Button id="show-secret" shrink={0} aria-controls="build-secret" disabled={action.busy} onClick={() => action.run(async () => {
        setSecret(secret ? null : (await request(path)).secret);
      })}>{secret ? t('hide') : t('show')}</Button>
      <Button id="reset-secret" shrink={0} disabled={action.busy} onClick={() => {
        action.clearMessage();
        setConfirming(true);
      }}>{t('reset')}</Button>
    </HStack>
    {confirming && <Modal open size="xs" role="alertdialog" aria-describedby="reset-warning" backdrop="static"
      onClose={action.busy ? undefined : cancelReset} onEntered={() => cancelButton.current?.focus()}>
      <Modal.Header closeButton={false}><Modal.Title>{t('resetBuildSecret')}</Modal.Title></Modal.Header>
      <Modal.Body>
        <p id="reset-warning">{t('resetWarning')}</p>
        <Feedback message={action.message} />
      </Modal.Body>
      <Modal.Footer>
        <Button id="cancel-reset" ref={cancelButton} disabled={action.busy} onClick={cancelReset}>{t('cancel')}</Button>
        <Button id="confirm-reset" appearance="primary" color="red" disabled={action.busy} loading={action.busy}
          onClick={resetSecret}>{t('confirmReset')}</Button>
      </Modal.Footer>
    </Modal>}
    {!confirming && <Feedback message={action.message} />}
  </Panel>;
}
