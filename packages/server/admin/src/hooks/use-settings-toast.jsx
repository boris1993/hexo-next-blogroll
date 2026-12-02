'use strict';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Message, useToaster } from 'rsuite';

export function useSettingsToast() {
  const { t } = useTranslation();
  const toaster = useToaster();

  return key => {
    const container = document.getElementById('settings-toasts');
    if (container) toaster.push(<Message type="success" role="status">{t(key)}</Message>, {
      placement: 'bottomEnd',
      container,
    });
  };
}
