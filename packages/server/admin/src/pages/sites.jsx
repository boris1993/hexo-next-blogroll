'use strict';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, HStack, Input, Notification, Panel, Placeholder, SelectPicker, VisuallyHidden } from 'rsuite';
import { moderate, request } from '../api/client.js';
import { ImportResult, ImportSites } from '../components/import-sites.jsx';
import { eligible, SiteTable } from '../components/site-table.jsx';
import { formatRequestError } from '../i18n/request-error.js';

export function Sites({ busy, setBusy, importing, onCloseImport, onPublishedChange, children }) {
  const { t } = useTranslation();
  const [filters, setFilters] = useState({ status: 'all', q: '', page: 1, limit: 10 });
  const [searchPending, setSearchPending] = useState(false);
  const [composing, setComposing] = useState(false);
  const requestVersion = useRef(0);
  const [result, setResult] = useState(null);
  const [listError, setListError] = useState(null);
  const [selected, setSelected] = useState([]);
  const [notice, setNotice] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const { status, q, page, limit } = filters;
  const trashed = status === 'deleted';
  const operations = trashed ? ['restore'] : ['approve', 'delete'];

  useEffect(() => {
    if (!searchPending || composing) return;
    const timer = setTimeout(() => setSearchPending(false), 500);
    return () => clearTimeout(timer);
  }, [q, searchPending, composing]);

  useEffect(() => {
    if (searchPending) return;
    const version = requestVersion.current;
    const params = new URLSearchParams({ status, page, limit });
    if (q.trim()) params.set('q', q.trim());
    request('/api/admin/v1/sites?' + params).then(data => {
      if (requestVersion.current !== version) return;
      const lastPage = Math.max(1, Math.ceil(data.total / limit));
      if (page > lastPage) {
        setFilters(current => ({ ...current, page: lastPage }));
      } else {
        setResult(data);
      }
    }).catch(error => { if (requestVersion.current === version) setListError(error); });
    return () => { requestVersion.current++; };
  }, [filters, searchPending]);

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function reload(changes = {}) {
    requestVersion.current++;
    setSelected([]);
    setListError(null);
    setResult(null);
    setFilters(current => ({ ...current, ...changes }));
  }

  function filter(changes) {
    setNotice(null);
    reload({ page: 1, ...changes });
  }

  function search(value) {
    setSearchPending(true);
    filter({ q: value });
  }

  function selectedFor(operation) {
    const applicable = result.items.filter(site => eligible(site, operation)).map(site => site.id);
    return selected.filter(id => applicable.includes(id));
  }

  function complete(key, { changedCount, approvedListChanged }, changes) {
    setNotice({ key, changedCount });
    reload(changes);
    if (approvedListChanged) onPublishedChange();
  }

  function imported(response) {
    onCloseImport();
    setNotice(null);
    const { skipped, changedCount, approvedListChanged } = response;
    if (changedCount) {
      setSearchPending(false);
      setComposing(false);
      reload({ status: 'approved', q: '', page: 1 });
    }
    if (skipped.length) {
      setImportResult(response);
    } else {
      setNotice({ key: 'importResult', changedCount });
      if (approvedListChanged) onPublishedChange();
    }
  }

  function dismissImportResult() {
    setImportResult(null);
    if (importResult.approvedListChanged) onPublishedChange();
  }

  async function mutate(operation, id) {
    setBusy(true);
    setNotice(null);
    try {
      const response = await moderate(operation, id ? [id] : selectedFor(operation), !id);
      complete(operation + 'Result', response);
    } catch (error) {
      setNotice({ error });
    } finally {
      setBusy(false);
    }
  }

  const pages = Math.max(1, Math.ceil((result?.total || 0) / limit));
  return <><main className="content moderation">
    <VisuallyHidden as="h1">{t('sites')}</VisuallyHidden>
    <Panel bordered>
      <HStack className="site-filters" align="end" wrap mb={16}>
        <label htmlFor="site-query">{t('search')}
          <Input id="site-query" type="search" placeholder={t('searchHint')} value={q} disabled={busy}
            onChange={search}
            onCompositionStart={event => { setComposing(true); search(event.currentTarget.value); }}
            onCompositionEnd={event => { setComposing(false); search(event.currentTarget.value); }} />
        </label>
        <SelectPicker id="site-status" label={t('status')} value={status} disabled={busy}
          searchable={false} cleanable={false} responsive={false}
          data={['all', 'pending', 'approved', 'deleted'].map(key => ({ value: key, label: t(key) }))}
          onChange={status => filter({ status })} />
      </HStack>
      {listError ? <div id="sites-error" role="alert">
        <p>{formatRequestError(t, listError, { fallback: 'listFailed' })}</p>
        <Button onClick={() => reload()}>{t('retry')}</Button></div>
        : !result ? <div role="status">
          <VisuallyHidden>{t('loading')}</VisuallyHidden>
          <Placeholder.Grid aria-hidden="true" columns={trashed ? 5 : 4} />
        </div> : <>
          <HStack className="bulk-toolbar" wrap py={12}>
            <span id="site-count">{t('totalSites', { count: result.total })}</span>
            <span>{t('selected', { count: selected.length })}</span>
            {operations.map(op => <Button key={op} id={'bulk-' + op} disabled={busy || !selectedFor(op).length}
              onClick={() => mutate(op)}>{t(op)}</Button>)}
          </HStack>
          <SiteTable items={result.items} trashed={trashed} operations={operations} busy={busy}
            selected={selected} setSelected={setSelected} onAction={mutate} />
          <HStack wrap mt={16}>
            <SelectPicker id="site-limit" className="page-size" label={t('pageSize')} value={limit} disabled={busy}
              searchable={false} cleanable={false} responsive={false}
              data={[1, 10, 25, 50].map(size => ({ value: size, label: String(size) }))}
              onChange={limit => filter({ limit })} />
            <Button id="previous-page" disabled={busy || page <= 1} onClick={() => filter({ page: page - 1 })}>{t('previous')}</Button>
            <span>{t('page', { page, pages })}</span>
            <Button id="next-page" disabled={busy || page >= pages} onClick={() => filter({ page: page + 1 })}>{t('next')}</Button>
          </HStack>
        </>}
    </Panel>
  </main>
    {importing && <ImportSites onClose={onCloseImport} onImport={imported} />}
    {importResult && <ImportResult result={importResult} onClose={dismissImportResult} />}
    <div className="toast-stack">
      {notice && <Notification id="moderation-result" type={notice.error ? 'error' : 'success'}
        role={notice.error ? 'alert' : 'status'}>
        {notice.error ? <>
          {formatRequestError(t, notice.error, { notFound: 'siteNotFound' })}
          <Button appearance="link" onClick={() => filter({ page })}>{t('refresh')}</Button>
        </> : t(notice.key, { count: notice.changedCount })}
      </Notification>}
      {children}
    </div>
  </>;
}
