import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
// Dil kurulumu ilk render'dan önce yapılmalı.
import './i18n';
import App from './App';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
