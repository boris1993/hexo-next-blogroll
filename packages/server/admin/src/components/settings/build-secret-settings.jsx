'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, Message, Panel, VStack, useToaster } from 'rsuite';
import { request, settings } from '../../api/client.js';
import { Feedback } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';

export function BuildSecretSettings() {
  const { t } = useTranslation();
  const toaster = useToaster();
  const action = useAction();
  const [secret, setSecret] = useState(null);
  const [confirming, setConfirming] = useState(false);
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

  return <Panel as="section" bordered id="build-secret-settings">
    <h2>{t('buildSecret')}</h2>
    <p>{t('buildSecretHint')}</p>
    {secret && <output id="build-secret" className="secret" aria-label={t('buildSecret')}>{secret}</output>}
    <HStack wrap>
      <Button id="show-secret" disabled={action.busy} onClick={() => action.run(async () => {
        setSecret(secret ? null : (await request(path)).secret);
      })}>{secret ? t('hide') : t('show')}</Button>
      <Button id="copy-secret" disabled={action.busy} onClick={() => action.run(copy)}>{t('copy')}</Button>
      <Button id="reset-secret" disabled={action.busy || confirming} onClick={() => setConfirming(true)}>{t('reset')}</Button>
    </HStack>
    {confirming && <VStack mt="1rem">
      <p id="reset-warning">{t('resetWarning')}</p>
      <HStack wrap>
        <Button id="confirm-reset" aria-describedby="reset-warning" disabled={action.busy} onClick={() => action.run(async () => {
          const result = await request(path + '/reset', 'POST', {});
          setSecret(result.secret);
          setConfirming(false);
          return 'secretReset';
        })}>{t('confirmReset')}</Button>
        <Button id="cancel-reset" disabled={action.busy} onClick={() => setConfirming(false)}>{t('cancel')}</Button>
      </HStack>
    </VStack>}
    <Feedback message={action.message} />
  </Panel>;
}
