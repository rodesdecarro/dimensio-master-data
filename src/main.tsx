import { StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installGlobalErrorHandlers, Notices } from './components/Notices';
import { STORAGE } from './config';
import { createRepository } from './data/backends';
import { StoreProvider } from './state/store';
import './styles.css';

// failed promises and uncaught errors are shown to the user (see Notices.tsx) instead of failing silently
installGlobalErrorHandlers();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* last resort: errors outside a page (header, store) still show an error screen */}
    <ErrorBoundary>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Store>
          <App />
        </Store>
      </BrowserRouter>
      <Notices />
    </ErrorBoundary>
  </StrictMode>,
);

/**
 * The data store, kept where .env says (VITE_STORAGE, see config.ts and data/backends.ts). Created inside the error
 * boundary, so an unknown storage name shows a readable error instead of a blank page.
 */
function Store({ children }: { children: ReactNode }) {
  const [repository] = useState(() => createRepository(STORAGE));
  return <StoreProvider repo={repository}>{children}</StoreProvider>;
}
