import React from 'react';
import { createRoot } from 'react-dom/client';
import { AccountGate } from './Account.jsx';
import { App } from './App.jsx';
import './style.css';
import './paper.css';
import './account.css';

const root = createRoot(document.getElementById('root'));
root.render(<AccountGate editor={App} />);
