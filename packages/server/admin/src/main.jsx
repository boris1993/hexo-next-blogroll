'use strict';

import React from 'react';
import { createRoot } from 'react-dom/client';
import 'rsuite/Button/styles/index.css';
import 'rsuite/Input/styles/index.css';
import 'rsuite/Placeholder/styles/index.css';
import 'rsuite/VisuallyHidden/styles/index.css';
import './style.css';
import { Portal } from './portal.jsx';

createRoot(document.getElementById('root')).render(<Portal />);
