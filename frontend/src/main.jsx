import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/dm-sans';
import './styles.css';
import './features.css';

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
