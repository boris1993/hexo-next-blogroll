'use strict';

import { createInstance } from 'i18next';
import en from './locales/en.json' with { type: 'json' };
import zhHans from './locales/zh-hans.json' with { type: 'json' };
import zhHant from './locales/zh-hant.json' with { type: 'json' };

export const languages = { en: 'English', 'zh-hans': '简体中文', 'zh-hant': '繁體中文' };

export function createAdminI18n() {
  const i18n = createInstance();
  i18n.init({
    resources: { en: { translation: en }, 'zh-hans': { translation: zhHans }, 'zh-hant': { translation: zhHant } },
    lng: initialLanguage(),
    fallbackLng: 'en',
    supportedLngs: Object.keys(languages),
    load: 'currentOnly',
    lowerCaseLng: true,
    initAsync: false,
    interpolation: { escapeValue: false },
  });
  return i18n;
}

export function detectLanguage(preferred) {
  for (const tag of preferred) {
    const [language, ...subtags] = tag.toLowerCase().split('-');
    if (language === 'en') return 'en';
    if (language !== 'zh') continue;
    if (subtags.includes('hans')) return 'zh-hans';
    if (subtags.some(part => ['hant', 'tw', 'hk', 'mo'].includes(part))) return 'zh-hant';
    return 'zh-hans';
  }
  return 'en';
}

export function preference(key, value) {
  try {
    const name = 'blogroll-' + key;
    if (value === undefined) return localStorage.getItem(name);
    localStorage.setItem(name, value);
  } catch {
    // Browsers that block storage can still use the controls for this page.
  }
}

export function initialLanguage() {
  const saved = preference('language');
  return Object.hasOwn(languages, saved) ? saved : detectLanguage(navigator.languages || [navigator.language]);
}
