import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ToastsProvider } from './components/Toasts';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastsProvider>
      <App />
    </ToastsProvider>
  </StrictMode>,
);
