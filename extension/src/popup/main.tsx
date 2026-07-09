import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import './index.css';

// The popup has no next-themes; follow the OS preference for dark/light (Spec 03 DoD).
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');
const applyTheme = (dark: boolean) => document.documentElement.classList.toggle('dark', dark);
applyTheme(prefersDark.matches);
prefersDark.addEventListener('change', (e) => applyTheme(e.matches));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
