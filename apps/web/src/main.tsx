import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ToastsProvider } from './components/Toasts';
import { IdentidadeProvider } from './contexts/IdentidadeContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <IdentidadeProvider>
      <ToastsProvider>
        <App />
      </ToastsProvider>
    </IdentidadeProvider>
  </StrictMode>,
);
