import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { prepareTelegramLaunch } from './telegram';

if (import.meta.env.MODE === 'telegram') prepareTelegramLaunch();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
