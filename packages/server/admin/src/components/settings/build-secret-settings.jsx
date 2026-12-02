'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Panel } from 'rsuite';
import { request, settings } from '../../api/client.js';
import { Feedback } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';

export function BuildSecretSettings() {
  const { t } = useTranslation();
  const action = useAction();
  const [secret, setSecret] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const path = settings + '/build-secret';

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      return 'copied';
    } catch {
      throw Object.assign(new Error(), { code: 'copyManually' });
    }
  }

  return <Panel as="section" bordered id="build-secret-settings">
    <h2>{t('buildSecret')}</h2>
    <p>{t('buildSecretHint')}</p>
    {secret && <output id="build-secret" className="secret" aria-label={t('buildSecret')}>{secret}</output>}
    <div className="actions">
      <Button id="show-secret" disabled={action.busy} onClick={() => action.run(async () => {
        setSecret(secret ? null : (await request(path)).secret);
      })}>{secret ? t('hide') : t('show')}</Button>
      <Button id="copy-secret" disabled={!secret || action.busy} onClick={() => action.run(copy)}>{t('copy')}</Button>
      <Button id="reset-secret" disabled={action.busy || confirming} onClick={() => setConfirming(true)}>{t('reset')}</Button>
    </div>
    {confirming && <div className="reset-confirmation">
      <p id="reset-warning">{t('resetWarning')}</p>
      <div className="actions">
        <Button id="confirm-reset" aria-describedby="reset-warning" disabled={action.busy} onClick={() => action.run(async () => {
          const result = await request(path + '/reset', 'POST', {});
          setSecret(result.secret);
          setConfirming(false);
          return 'secretReset';
        })}>{t('confirmReset')}</Button>
        <Button id="cancel-reset" disabled={action.busy} onClick={() => setConfirming(false)}>{t('cancel')}</Button>
      </div>
    </div>}
    <Feedback message={action.message} />
  </Panel>;
}
