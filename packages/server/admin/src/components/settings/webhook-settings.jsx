'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, List, Message, Panel, Text, Toggle, VStack } from 'rsuite';
import { request, webhooks, webhookStatus } from '../../api/client.js';
import { Feedback, Field, onForm, Submit } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';
import { SettingsPlaceholder } from './settings-placeholder.jsx';

function WebhookLoadError({ retry }) {
  const { t } = useTranslation();
  return <div><p role="alert">{t('webhookLoadFailed')}</p><Button onClick={retry}>{t('retry')}</Button></div>;
}

export function WebhookSettings({ deployment }) {
  const { t } = useTranslation();
  const { enabled, targets, refresh } = deployment;
  const action = useAction();
  const switchAction = useAction();
  const [editing, setEditing] = useState(null);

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
      return 'webhookSaved';
    });
  }

  return <Panel as="section" bordered id="webhook-settings">
    <h2>{t('webhooks')}</h2>
    <VStack align="stretch" spacing="1rem">
      {enabled.failed ? <WebhookLoadError retry={() => refresh(['enabled'])} />
        : enabled.data === undefined ? <SettingsPlaceholder rows={1} />
          : <Toggle id="webhooks-enabled" self="flex-start" checked={enabled.data} disabled={switchAction.busy}
            onChange={nextEnabled => switchAction.run(async () => {
              await request(webhookStatus, 'PATCH', { webhooksEnabled: nextEnabled });
              await refresh(['enabled']);
            })}>{t('webhooksEnabled')}</Toggle>}
      <Feedback message={switchAction.message} />
      {targets.failed ? <WebhookLoadError retry={() => refresh(['targets'])} />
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
              <Button id={'remove-webhook-' + target.id} appearance="ghost" color="red" disabled={action.busy} onClick={() => action.run(async () => {
                await request(webhooks + '/' + target.id, 'DELETE');
                await refresh(['targets']);
                if (editing?.id === target.id) setEditing(null);
                return 'webhookRemoved';
              })}>{t('remove')}</Button>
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
      <Feedback message={action.message} />
    </VStack>
  </Panel>;
}
