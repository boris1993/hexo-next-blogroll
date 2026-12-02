'use strict';

import React from 'react';
import { createRoot } from 'react-dom/client';
import { config } from '@fortawesome/fontawesome-svg-core';
import '@fortawesome/fontawesome-svg-core/styles.css';
import 'rsuite/dist/rsuite.css';
import './style.css';
import { Portal } from './components/layout/portal.jsx';

config.autoAddCss = false;
createRoot(document.getElementById('root')).render(<Portal />);
