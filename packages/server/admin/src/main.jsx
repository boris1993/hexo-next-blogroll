'use strict';

import React from 'react';
import { createRoot } from 'react-dom/client';
import { config } from '@fortawesome/fontawesome-svg-core';
import '@fortawesome/fontawesome-svg-core/styles.css';
import 'rsuite/Button/styles/index.css';
import 'rsuite/Dropdown/styles/index.css';
import 'rsuite/Input/styles/index.css';
import 'rsuite/Placeholder/styles/index.css';
import 'rsuite/Toggle/styles/index.css';
import 'rsuite/VisuallyHidden/styles/index.css';
import './style.css';
import { Portal } from './portal.jsx';

config.autoAddCss = false;
createRoot(document.getElementById('root')).render(<Portal />);
