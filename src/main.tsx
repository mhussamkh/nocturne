import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { seedLocalSnapshot } from './net/local';

function boot(data: unknown) {
  // When hosted as a Claude artifact, a hot-reload snapshot can restore a solo game.
  const local = (data as { local?: unknown } | undefined)?.local;
  if (local) seedLocalSnapshot(local);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(boot);
else boot(hot?.data ?? {});
