import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GameProvider } from './core/GameContext';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GameProvider>
      <App />
    </GameProvider>
  </StrictMode>,
);
