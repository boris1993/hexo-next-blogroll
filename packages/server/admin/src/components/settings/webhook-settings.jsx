'use strict';

import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, List, Message, Modal, Panel, Text, Toggle, VStack } from 'rsuite';
import { request, webhooks, webhookStatus } from '../../api/client.js';
import { Feedback, Field, onForm, Submit } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';
import { useSettingsToast } from '../../hooks/use-settings-toast.jsx';
import { formatRequestError } from '../../i18n/request-error.js';
import { SettingsPlaceholder } from './settings-placeholder.jsx';

function WebhookLoadError({ error, retry }) {
  const { t } = useTranslation();
  return <div><p role="alert">{formatRequestError(t, error, { fallback: 'webhookLoadFailed' })}</p>
    <Button onClick={retry}>{t('retry')}</Button></div>;
}

export function WebhookSettings({ deployment }) {
  const { t } = useTranslation();
  const showSuccess = useSettingsToast();
  const { enabled, targets, refresh } = deployment;
  const action = useAction();
  const switchAction = useAction();
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const cancelRemoveButton = useRef(null);

  function cancelRemove() {
    action.clearMessage();
    setRemoving(null);
  }

  function removeWebhook() {
    return action.run(async () => {
      await request(webhooks + '/' + removing.id, 'DELETE');
      await refresh(['targets']);
      if (editing?.id === removing.id) setEditing(null);
      setRemoving(null);
      showSuccess('webhookRemoved');
    });
  }

  function save({ name, url }, form) {
    return action.run(async () => {
      if (!targets.data) return;
      const data = { name };
      if (url || !editing) data.url = url;
      if (editing) await request(webhooks + '/' + editing.id, 'PATCH', data);
      else await request(webhooks, 'POST', data);
      form.elements.url.value = '';
      form.reset();
      setEditing(null);
      await refresh(['targets']);
      showSuccess('webhookSaved');
    });
  }

  return <Panel as="section" bordered id="webhook-settings">
    <h2>{t('webhooks')}</h2>
    <VStack align="stretch" spacing="1rem">
      {enabled.error ? <WebhookLoadError error={enabled.error} retry={() => refresh(['enabled'])} />
        : enabled.data === undefined ? <SettingsPlaceholder rows={1} />
          : <Toggle id="webhooks-enabled" self="flex-start" checked={enabled.data} disabled={switchAction.busy}
            onChange={nextEnabled => switchAction.run(async () => {
              await request(webhookStatus, 'PATCH', { webhooksEnabled: nextEnabled });
              await refresh(['enabled']);
            })}>{t('webhooksEnabled')}</Toggle>}
      <Feedback message={switchAction.message} />
      {targets.error ? <WebhookLoadError error={targets.error} retry={() => refresh(['targets'])} />
        : !targets.data ? <SettingsPlaceholder rows={3} /> : <>
          {enabled.data && !targets.data.length && <Message id="webhook-warning" type="warning" role="status">{t('noTargets')}</Message>}
          {targets.data.length > 0 && <List size="sm" className="webhook-list">{targets.data.map(target => <List.Item key={target.id}>
            <HStack>
              <VStack flex={1} className="settings-item-name" spacing={0}>
                <strong>{target.name}</strong>
                <Text as="small" size="sm" muted>{target.hostname}</Text>
              </VStack>
              <Button id={'edit-webhook-' + target.id} appearance="ghost" disabled={action.busy}
                onClick={() => setEditing(target)}>{t('edit')}</Button>
              <Button id={'remove-webhook-' + target.id} appearance="ghost" color="red" disabled={action.busy} onClick={() => {
                action.clearMessage();
                setRemoving(target);
              }}>{t('remove')}</Button>
            </HStack>
          </List.Item>)}</List>}
        </>}
      <form key={editing?.id || 'new'} id="webhook-form" method="post" onSubmit={onForm(save)}>
        <h3>{editing ? t('editWebhook') : t('addWebhook')}</h3>
        <Field id="webhook-name" name="name" label={t('webhookName')} defaultValue={editing?.name || ''} autoComplete="off" />
        <Field id="webhook-url" name="url" label={t('webhookUrl')} type="url" required={!editing}
          hint={editing ? t('keepUrl') : undefined} autoComplete="off" spellCheck={false} />
        <HStack wrap><Submit busy={action.busy} disabled={!targets.data}>{editing ? t('save') : t('addWebhook')}</Submit>
          {editing && <Button appearance="subtle" disabled={action.busy} onClick={() => setEditing(null)}>{t('cancel')}</Button>}
        </HStack>
      </form>
      {!removing && <Feedback message={action.message} nameLabel="webhookName" />}
    </VStack>
    {removing && <Modal open size="xs" role="alertdialog" aria-describedby="remove-webhook-warning" backdrop="static"
      onClose={action.busy ? undefined : cancelRemove} onEntered={() => cancelRemoveButton.current?.focus()}>
      <Modal.Header closeButton={false}><Modal.Title>{t('removeWebhook')}</Modal.Title></Modal.Header>
      <Modal.Body>
        <p id="remove-webhook-warning">{t('removeWebhookWarning', { name: removing.name, hostname: removing.hostname })}</p>
        <Feedback message={action.message} />
      </Modal.Body>
      <Modal.Footer>
        <Button id="cancel-remove-webhook" ref={cancelRemoveButton} disabled={action.busy} onClick={cancelRemove}>{t('cancel')}</Button>
        <Button id="confirm-remove-webhook" appearance="primary" color="red" disabled={action.busy} loading={action.busy}
          onClick={removeWebhook}>{t('remove')}</Button>
      </Modal.Footer>
    </Modal>}
  </Panel>;
}
