'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, List, Message, Panel, Text, Toggle, VStack } from 'rsuite';
import { request, settings, webhooks } from '../../api/client.js';
import { Feedback, Field, onForm, Submit } from '../forms.jsx';
import { useAction } from '../../hooks/use-action.js';

export function WebhookSettings({ deployment }) {
  const { t } = useTranslation();
  const { config, failed, refresh } = deployment;
  const action = useAction();
  const [editing, setEditing] = useState(null);

  function save({ name, url }, form) {
    return action.run(async () => {
      const data = { name };
      if (url || !editing) data.url = url;
      if (editing) await request(webhooks + '/' + editing.id, 'PATCH', data);
      else await request(webhooks, 'POST', data);
      form.elements.url.value = '';
      form.reset();
      setEditing(null);
      await refresh();
      return 'webhookSaved';
    });
  }

  return <Panel as="section" bordered id="webhook-settings">
    <h2>{t('webhooks')}</h2>
    {failed ? <><p role="alert">{t('webhookLoadFailed')}</p><Button onClick={refresh}>{t('retry')}</Button></>
      : !config ? <p role="status">{t('loading')}</p> : <VStack align="stretch" spacing="1rem">
        <Toggle id="webhooks-enabled" self="flex-start" checked={config.enabled} disabled={action.busy}
          onChange={enabled => {
            action.run(async () => {
              await request(settings + '/webhooks', 'PATCH', { webhooksEnabled: enabled });
              await refresh();
            });
          }}>{t('webhooksEnabled')}</Toggle>
        <>
          {config.enabled && !config.targets.length && <Message id="webhook-warning" type="warning" role="status">{t('noTargets')}</Message>}
          {config.targets.length > 0 && <List size="sm" className="webhook-list">{config.targets.map(target => <List.Item key={target.id}>
            <HStack>
              <VStack flex={1} className="settings-item-name" spacing={0}>
                <strong>{target.name}</strong>
                <Text as="small" size="sm" muted>{target.hostname}</Text>
              </VStack>
              <Button id={'edit-webhook-' + target.id} disabled={action.busy} onClick={() => setEditing(target)}>{t('edit')}</Button>
              <Button id={'remove-webhook-' + target.id} appearance="subtle" disabled={action.busy} onClick={() => action.run(async () => {
                await request(webhooks + '/' + target.id, 'DELETE');
                await refresh();
                if (editing?.id === target.id) setEditing(null);
                return 'webhookRemoved';
              })}>{t('remove')}</Button>
            </HStack>
          </List.Item>)}</List>}
        </>
        <form key={editing?.id || 'new'} id="webhook-form" method="post" onSubmit={onForm(save)}>
          <h3>{editing ? t('editWebhook') : t('addWebhook')}</h3>
          <Field id="webhook-name" name="name" label={t('webhookName')} defaultValue={editing?.name || ''} autoComplete="off" />
          <Field id="webhook-url" name="url" label={t('webhookUrl')} type="url" required={!editing}
            hint={editing ? t('keepUrl') : undefined} autoComplete="off" spellCheck={false} />
          <HStack wrap><Submit busy={action.busy}>{editing ? t('save') : t('addWebhook')}</Submit>
            {editing && <Button appearance="subtle" disabled={action.busy} onClick={() => setEditing(null)}>{t('cancel')}</Button>}
          </HStack>
        </form>
        <Feedback message={action.message} />
      </VStack>}
  </Panel>;
}
