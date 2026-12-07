'use strict';

import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, List, Modal, Panel } from 'rsuite';
import { passkeys, registerPasskey, request } from '../../api/client.js';
import { Feedback, Field, onForm, Submit } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';
import { useSettingsRequest } from '../../hooks/use-settings-request.js';
import { SettingsLoadError, SettingsPlaceholder } from './settings-placeholder.jsx';

const loadPasskeys = () => request(passkeys);

function RenamePasskey({ passkey, onClose, onSave }) {
  const { t } = useTranslation();
  const action = useAction();
  const nameInput = useRef(null);

  function save({ name }) {
    return action.run(async () => {
      const trimmedName = name.trim();
      if (!trimmedName) {
        throw Object.assign(new Error('Empty passkey name'), { code: 'REQUIRED', field: 'name' });
      }
      if ([...trimmedName].length > 32768) {
        throw Object.assign(new Error('Long passkey name'), { code: 'TOO_LONG', field: 'name', params: { max: 32768 } });
      }
      const saved = await request(passkeys + '/' + passkey.id, 'PATCH', { name: trimmedName });
      onSave(saved);
    });
  }

  return <Modal open size="xs" onClose={action.busy ? undefined : onClose} onEntered={() => nameInput.current?.focus()}>
    <Modal.Header closeButton={false}><Modal.Title>{t('renamePasskey')}</Modal.Title></Modal.Header>
    <form id="rename-passkey-form" method="post" onSubmit={onForm(save)}>
      <Modal.Body>
        <Field ref={nameInput} id="passkey-name" name="name" label={t('passkeyName')}
          defaultValue={passkey.name} autoComplete="off" readOnly={action.busy} />
        <Feedback message={action.message} nameLabel="passkeyName" />
      </Modal.Body>
      <Modal.Footer>
        <Submit busy={action.busy} disabled={action.busy}>{t('save')}</Submit>
        <Button type="button" appearance="subtle" disabled={action.busy} onClick={onClose}>{t('cancel')}</Button>
      </Modal.Footer>
    </form>
  </Modal>;
}

export function PasskeySettings() {
  const { t, i18n } = useTranslation();
  const list = useSettingsRequest(loadPasskeys);
  const [editing, setEditing] = useState(null);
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
          <HStack shrink={0}>
            <Button appearance="ghost" aria-label={t('renamePasskeyLabel', { name: key.name })} disabled={action.busy}
              onClick={() => setEditing(key)}>{t('rename')}</Button>
            <Button appearance="ghost" color="red" aria-label={t('remove') + ' ' + key.name} disabled={action.busy}
              onClick={() => action.run(async () => {
                await request(passkeys + '/' + key.id, 'DELETE');
                setKeys(current => (current ?? list.data).filter(item => item.id !== key.id));
              })}>{t('remove')}</Button>
          </HStack>
        </HStack>
      </List.Item>)}
    </List> : <p>{t('noPasskeys')}</p>)}
    <Feedback message={action.message} />
    <Button id="add-passkey" appearance="primary" loading={action.busy} disabled={!keys || action.busy}
      onClick={() => action.run(async () => {
        const key = await registerPasskey(i18n.resolvedLanguage);
        setKeys(current => [...(current ?? list.data), key]);
      })}>{t('addPasskey')}</Button>
    {editing && <RenamePasskey passkey={editing} onClose={() => setEditing(null)} onSave={saved => {
      setKeys(current => (current ?? list.data).map(key => key.id === saved.id ? saved : key));
      setEditing(null);
    }} />}
  </Panel>;
}
