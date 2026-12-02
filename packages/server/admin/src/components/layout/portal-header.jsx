'use strict';

import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSun as regularFaSun } from '@fortawesome/free-regular-svg-icons';
import { faCheck, faLanguage, faMoon as solidFaMoon } from '@fortawesome/free-solid-svg-icons';
import { Dropdown, HStack, Text, Toggle, VisuallyHidden } from 'rsuite';
import { useTranslation } from 'react-i18next';
import { languages, preference } from '../../i18n/locale.js';

export function PortalHeader({ theme, onThemeChange, children }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  return <header className="topbar"><HStack className="bar-inner" wrap>
      <HStack><Text as="span" size="lg" weight="semibold">Blogroll</Text>
        <Text as="span" className="brand-caption" size="sm" muted>{t('admin')}</Text></HStack>
      <HStack className="preferences">
        <Dropdown id="language" appearance="subtle" aria-label={t('language')} title={<FontAwesomeIcon icon={faLanguage} aria-hidden="true" />}
          noCaret placement="bottomEnd" activeKey={language} onSelect={value => {
            i18n.changeLanguage(value);
            preference('language', value);
          }}>
          {Object.entries(languages).map(([value, name]) => <Dropdown.Item key={value} eventKey={value}
            lang={value} aria-current={value === language || undefined} aria-checked={undefined}
            icon={<FontAwesomeIcon icon={faCheck} aria-hidden="true" style={{ visibility: value === language ? 'visible' : 'hidden' }} />}>
            {name}
          </Dropdown.Item>)}
        </Dropdown>
        <Toggle id="theme" label={<VisuallyHidden>{t('darkMode')}</VisuallyHidden>} color="blue"
          checked={theme === 'dark'} checkedChildren={<FontAwesomeIcon icon={solidFaMoon} aria-hidden="true" />}
          unCheckedChildren={<FontAwesomeIcon icon={regularFaSun} aria-hidden="true" />}
          onChange={checked => onThemeChange(checked ? 'dark' : 'light')} />
        {children}
      </HStack>
    </HStack></header>;
}
