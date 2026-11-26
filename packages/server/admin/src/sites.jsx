'use strict';

import React, { useEffect, useRef, useState } from 'react';
import { Button, Input, Placeholder, VisuallyHidden } from 'rsuite';
import { moderate, request } from './api.js';

function eligible(site, operation) {
  if (site.deletedAt) return operation === 'restore';
  return operation === 'delete' || (operation === 'approve' && !site.isApproved);
}

export function Sites({ t, language, onPublishedChange, children }) {
  const [filters, setFilters] = useState({ status: 'all', q: '', page: 1, limit: 10 });
  const [searchPending, setSearchPending] = useState(false);
  const [composing, setComposing] = useState(false);
  const requestVersion = useRef(0);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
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
    }).catch(() => { if (requestVersion.current === version) setFailed(true); });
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
    setFailed(false);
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

  async function mutate(operation, id) {
    setBusy(true);
    setNotice(null);
    try {
      const response = await moderate(operation, id ? [id] : selectedFor(operation), !id);
      const { changedCount } = response;
      const suffix = changedCount === 0 ? 'None' : changedCount === 1 ? 'One' : 'Count';
      setNotice({ key: operation + suffix, changedCount });
      reload();
      if (response.approvedListChanged) onPublishedChange();
    } catch (error) {
      setNotice({ error: error.code === 'NOT_FOUND' ? 'siteNotFound' : error.code || 'requestError' });
    } finally {
      setBusy(false);
    }
  }

  const allSelected = selected.length > 0 && selected.length === result?.items.length;
  const pages = Math.max(1, Math.ceil((result?.total || 0) / limit));
  return <><main className="content moderation">
    <h1>{t.sites}</h1>
    <div className="card">
      <div className="site-filters">
        <label htmlFor="site-query">{t.search}
          <Input id="site-query" type="search" placeholder={t.searchHint} value={q} disabled={busy}
            onChange={search}
            onCompositionStart={event => { setComposing(true); search(event.currentTarget.value); }}
            onCompositionEnd={event => { setComposing(false); search(event.currentTarget.value); }} />
        </label>
        <label htmlFor="site-status">{t.status}
          <select id="site-status" value={status} disabled={busy} onChange={event => filter({ status: event.target.value })}>
            {['all', 'pending', 'approved', 'deleted'].map(key => <option key={key} value={key}>{t[key]}</option>)}
          </select>
        </label>
      </div>
      {failed ? <div id="sites-error" role="alert"><p>{t.listFailed}</p>
        <Button onClick={() => reload()}>{t.retry}</Button></div>
        : !result ? <div role="status">
          <VisuallyHidden>{t.loading}</VisuallyHidden>
          <Placeholder.Grid aria-hidden="true" columns={trashed ? 5 : 4} />
        </div> : <>
          <div className="bulk-toolbar">
            <span id="site-count">{t.totalSites.replace('{count}', result.total)}</span>
            <span>{t.selected.replace('{count}', selected.length)}</span>
            {operations.map(op => <Button key={op} id={'bulk-' + op} disabled={busy || !selectedFor(op).length}
              onClick={() => mutate(op)}>{t[op]}</Button>)}
          </div>
          {result.items.length ? <div className="table-scroll">
            <table aria-label={t.sites}><thead><tr>
              <th><input id="select-page" type="checkbox" aria-label={t.selectPage} checked={allSelected} disabled={busy}
                ref={input => { if (input) input.indeterminate = !!selected.length && !allSelected; }}
                onChange={() => setSelected(allSelected ? [] : result.items.map(site => site.id))} /></th>
              <th scope="col">{t.site}</th><th scope="col">{t.approval}</th>
              {trashed && <th scope="col">{t.deletedAt}</th>}<th scope="col">{t.actions}</th>
            </tr></thead><tbody>{result.items.map(site => <tr key={site.id} id={'site-' + site.id}>
              <td><input id={'select-site-' + site.id} type="checkbox" aria-label={t.selectSite.replace('{name}', () => site.siteName)}
                checked={selected.includes(site.id)} disabled={busy} onChange={event => {
                  const checked = event.target.checked;
                  setSelected(current => checked ? [...current, site.id] : current.filter(id => id !== site.id));
                }} /></td>
              <td><strong>{site.siteName}</strong><div>{site.siteDescription}</div>
                <div className="site-urls"><a href={site.siteUrl} target="_blank" rel="noreferrer">{site.siteUrl}</a>
                  <a href={site.faviconUrl} target="_blank" rel="noreferrer">{t.favicon}</a></div></td>
              <td><span className="state">{site.isApproved ? t.approved : t.pending}</span></td>
              {trashed && <td><time dateTime={site.deletedAt}>{new Date(site.deletedAt).toLocaleString(language)}</time></td>}
              <td><div className="row-actions">{operations.map(op => <Button key={op} id={op + '-site-' + site.id}
                disabled={busy || !eligible(site, op)} onClick={() => mutate(op, site.id)} appearance="subtle">{t[op]}</Button>)}</div></td>
            </tr>)}</tbody></table>
          </div> : <p id="sites-empty" role="status">{t.noSites}</p>}
          <div className="pager">
            <label htmlFor="site-limit">{t.pageSize}
              <select id="site-limit" value={limit} disabled={busy} onChange={event => filter({ limit: Number(event.target.value) })}>
                {[1, 10, 25, 50].map(size => <option key={size}>{size}</option>)}
              </select></label>
            <Button id="previous-page" disabled={busy || page <= 1} onClick={() => filter({ page: page - 1 })}>{t.previous}</Button>
            <span>{t.page.replace('{page}', page).replace('{pages}', pages)}</span>
            <Button id="next-page" disabled={busy || page >= pages} onClick={() => filter({ page: page + 1 })}>{t.next}</Button>
          </div>
        </>}
    </div>
  </main>
    <div className="toast-stack">
      {notice && <div id="moderation-result" role={notice.error ? 'alert' : 'status'} className="result-toast">
        {notice.error ? <>
          {t[notice.error] || t.requestError}
          <Button appearance="link" onClick={() => filter({ page })}>{t.refresh}</Button>
        </> : t[notice.key].replace('{count}', notice.changedCount)}
      </div>}
      {children}
    </div>
  </>;
}
