import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { LocalStorageRepository } from './data/localStorageRepository';
import { StoreProvider } from './state/store';
import './styles.css';

// Swap this for another MasterDataRepository implementation (e.g. an HTTP API) later.
const repository = new LocalStorageRepository();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <StoreProvider repo={repository}>
        <App />
      </StoreProvider>
    </BrowserRouter>
  </StrictMode>,
);
