'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, HStack, Tag, VisuallyHidden } from 'rsuite';

export function eligible(site, operation) {
  if (site.deletedAt) return operation === 'restore';
  return operation === 'delete' || (operation === 'approve' && !site.isApproved);
}

function webUrl(value) {
  if (!/^https?:\/\//i.test(value)) return false;
  const url = URL.parse(value);
  return !!url?.hostname && !url.username && !url.password;
}

export function SiteTable({ items, trashed, operations, busy, selected, setSelected, onAction }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const allSelected = selected.length > 0 && selected.length === items.length;
  return items.length ? <div className="table-scroll">
    <table aria-label={t('sites')}><thead><tr>
      <th><Checkbox inputProps={{ id: 'select-page' }} checked={allSelected} disabled={busy}
        indeterminate={!!selected.length && !allSelected}
        onChange={() => setSelected(allSelected ? [] : items.map(site => site.id))}>
        <VisuallyHidden>{t('selectPage')}</VisuallyHidden>
      </Checkbox></th>
      <th scope="col">{t('site')}</th><th scope="col">{t('approval')}</th>
      {trashed && <th scope="col">{t('deletedAt')}</th>}<th scope="col">{t('actions')}</th>
    </tr></thead><tbody>{items.map(site => <tr key={site.id} id={'site-' + site.id}>
      <td><Checkbox inputProps={{ id: 'select-site-' + site.id }} checked={selected.includes(site.id)} disabled={busy}
        onChange={(_, checked) => setSelected(current => checked ? [...current, site.id] : current.filter(id => id !== site.id))}>
        <VisuallyHidden>{t('selectSite', { name: site.siteName })}</VisuallyHidden>
      </Checkbox></td>
      <td><strong>{site.siteName}</strong><div>{site.siteDescription}</div>
        <HStack wrap>
          {webUrl(site.siteUrl) ? <a href={site.siteUrl} target="_blank" rel="noreferrer">{site.siteUrl}</a> : <span>{site.siteUrl}</span>}
          {webUrl(site.faviconUrl) ? <a href={site.faviconUrl} target="_blank" rel="noreferrer">{t('favicon')}</a>
            : site.faviconUrl && <span>{site.faviconUrl}</span>}
        </HStack></td>
      <td><Tag>{site.isApproved ? t('approved') : t('pending')}</Tag></td>
      {trashed && <td><time dateTime={site.deletedAt}>{new Date(site.deletedAt).toLocaleString(language)}</time></td>}
      <td><HStack wrap>{operations.map(op => <Button key={op} id={op + '-site-' + site.id}
        disabled={busy || !eligible(site, op)} onClick={() => onAction(op, site.id)} appearance="subtle">{t(op)}</Button>)}</HStack></td>
    </tr>)}</tbody></table>
  </div> : <p id="sites-empty" role="status">{t('noSites')}</p>;
}
