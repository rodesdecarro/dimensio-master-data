import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installGlobalErrorHandlers, Notices } from './components/Notices';
import { LocalStorageRepository } from './data/localStorageRepository';
import { StoreProvider } from './state/store';
import './styles.css';

// Swap this for another MasterDataRepository implementation (e.g. an HTTP API) later.
const repository = new LocalStorageRepository();

// failed promises and uncaught errors are shown to the user (see Notices.tsx) instead of failing silently
installGlobalErrorHandlers();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* last resort: errors outside a page (header, store) still show an error screen */}
    <ErrorBoundary>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <StoreProvider repo={repository}>
          <App />
        </StoreProvider>
      </BrowserRouter>
      <Notices />
    </ErrorBoundary>
  </StrictMode>,
);
