'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Modal } from 'rsuite';
import { request } from '../api/client.js';
import { Feedback, onForm, Submit } from './forms.jsx';

export function ImportSites({ onClose, onImport }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function importLinks({ source }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await request('/api/admin/v1/sites/import', 'POST', { source });
      onImport(response);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  return <Modal open size="sm" backdrop="static" aria-labelledby="link-import-title"
    onClose={busy ? undefined : onClose}>
    <Modal.Header closeButton={false}><Modal.Title id="link-import-title">{t('importLinks')}</Modal.Title></Modal.Header>
    <form id="link-import-form" method="post" onSubmit={onForm(importLinks)} aria-busy={busy}>
      <Modal.Body>
        <Input id="link-import-source" name="source" as="textarea" rows={9} aria-label={t('importSource')}
          placeholder={'{% linkgrid %}\n...\n{% endlinkgrid %}'} spellCheck={false} disabled={busy} required />
        <Feedback message={error} />
      </Modal.Body>
      <Modal.Footer>
        <Button disabled={busy} onClick={onClose}>{t('cancel')}</Button>
        <Submit busy={busy} disabled={busy}>{t('importSubmit')}</Submit>
      </Modal.Footer>
    </form>
  </Modal>;
}

export function ImportResult({ result, onClose }) {
  const { t } = useTranslation();
  const { changedCount, skipped } = result;
  return <Modal open size="sm" aria-labelledby="link-import-result-title"
    aria-describedby="link-import-summary" onClose={onClose}>
    <Modal.Header closeButton={false}>
      <Modal.Title id="link-import-result-title">{t('importResultsTitle')}</Modal.Title>
    </Modal.Header>
    <Modal.Body>
      <p id="link-import-summary">
        {t('importResult', { count: changedCount })}{' '}{t('importSkipped', { count: skipped.length })}
      </p>
      <table className="import-skipped">
        <thead><tr>
          <th scope="col">{t('validationSiteName')}</th>
          <th scope="col">URL</th>
        </tr></thead>
        <tbody>
          {skipped.map(({ siteName, siteUrl }, index) => <tr key={index}>
            <td>{siteName}</td>
            <td>{siteUrl}</td>
          </tr>)}
        </tbody>
      </table>
    </Modal.Body>
    <Modal.Footer>
      <Button id="close-link-import-result" appearance="primary" onClick={onClose}>{t('close')}</Button>
    </Modal.Footer>
  </Modal>;
}
