'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, List, Panel } from 'rsuite';
import { passkey, request, settings } from '../../api/client.js';
import { Feedback, Field, onForm, Submit } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';
import { useSettingsRequest } from '../../hooks/use-settings-request.js';
import { SettingsLoadError, SettingsPlaceholder } from './settings-placeholder.jsx';

const loadPasskeys = () => request(settings + '/passkeys');

export function PasskeySettings() {
  const { t } = useTranslation();
  const list = useSettingsRequest(loadPasskeys);
  const [updatedKeys, setKeys] = useState(null);
  const keys = updatedKeys ?? list.data;
  const action = useAction();

  return <Panel as="section" bordered>
    <h2>{t('passkeys')}</h2>
    {list.error ? <SettingsLoadError {...list} /> : !keys && <SettingsPlaceholder rows={3} />}
    {keys && (keys.length ? <List size="sm" mb="1rem" className="passkeys">
      {keys.map(key => <List.Item key={key.id}>
        <HStack justify="space-between">
          <span className="settings-item-name">{key.name}</span>
          <Button appearance="subtle" shrink={0} aria-label={t('remove') + ' ' + key.name} disabled={action.busy}
            onClick={() => action.run(async () => {
              await request(settings + '/passkeys/' + key.id, 'DELETE');
              setKeys(current => (current ?? list.data).filter(item => item.id !== key.id));
            })}>{t('remove')}</Button>
        </HStack>
      </List.Item>)}
    </List> : <p>{t('noPasskeys')}</p>)}
    <form id="passkey-form" method="post" onSubmit={onForm(({ name }, form) => action.run(async () => {
      if (!keys) return;
      const key = await passkey(name);
      setKeys(current => [...(current ?? list.data), key]);
      form.reset();
    }))}>
      <Field name="name" label={t('passkeyName')} autoComplete="off" />
      <Feedback message={action.message} />
      <Submit busy={action.busy} disabled={!keys}>{t('addPasskey')}</Submit>
    </form>
  </Panel>;
}
