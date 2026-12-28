import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GameProvider } from './core/GameContext';
import { TickProvider } from './core/TickContext';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GameProvider>
      <TickProvider>
        <App />
      </TickProvider>
    </GameProvider>
  </StrictMode>,
);
