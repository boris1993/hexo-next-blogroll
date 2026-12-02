'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Placeholder, VisuallyHidden } from 'rsuite';
import { Feedback } from '../forms.jsx';

export function SettingsPlaceholder({ rows = 2 }) {
  const { t } = useTranslation();
  return <div role="status">
    <VisuallyHidden>{t('loading')}</VisuallyHidden>
    <Placeholder.Paragraph rows={rows} aria-hidden="true" />
  </div>;
}

export function SettingsLoadError({ error, retry }) {
  const { t } = useTranslation();
  return <div>
    <Feedback message={error} />
    <Button onClick={retry}>{t('retry')}</Button>
  </div>;
}
