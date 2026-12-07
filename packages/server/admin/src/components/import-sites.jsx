'use strict';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Message, Modal } from 'rsuite';
import { request } from '../api/client.js';
import { Field, onForm, Submit } from './forms.jsx';

export function ImportSites({ onClose, onImport }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function importLinks({ source, blogUrl }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const url = blogUrl.trim();
      const response = await request('/api/admin/v1/sites/import', 'POST', { source, ...(url && { blogUrl: url }) });
      onImport(response);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  const errorKey = error?.code === 'INVALID_IMPORT_ROW' && Number.isInteger(error.line)
    ? 'invalidImportLine' : error?.code;
  return <Modal open size="sm" backdrop="static" aria-labelledby="link-import-title"
    aria-describedby="link-import-summary" onClose={busy ? undefined : onClose}>
    <Modal.Header closeButton={false}><Modal.Title id="link-import-title">{t('importLinks')}</Modal.Title></Modal.Header>
    <form id="link-import-form" method="post" onSubmit={onForm(importLinks)} aria-busy={busy}>
      <Modal.Body>
        <p className="intro" id="link-import-summary">{t('importSummary')}</p>
        <Field id="link-import-source" name="source" as="textarea" rows={9} label={t('importSource')}
          hint={t('importSourceHint')} spellCheck={false} disabled={busy} />
        <Field id="link-import-url" name="blogUrl" label={t('importBlogUrl')} hint={t('importBlogUrlHint')}
          inputMode="url" autoComplete="off" spellCheck={false} required={false} disabled={busy} />
        {error && <Message type="error" role="alert" my={12}>
          {t([errorKey || 'requestError', 'requestError'], { line: error.line })}
        </Message>}
      </Modal.Body>
      <Modal.Footer>
        <Button disabled={busy} onClick={onClose}>{t('cancel')}</Button>
        <Submit busy={busy} disabled={busy}>{t('importSubmit')}</Submit>
      </Modal.Footer>
    </form>
  </Modal>;
}
