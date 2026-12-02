'use strict';

import React, { useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { createAdminI18n } from '../i18n/locale.js';

export function AdminLanguageProvider({ children }) {
  const [i18n] = useState(createAdminI18n);
  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
