import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Prevent mouse-wheel scrolling from accidentally changing focused number input values
document.addEventListener(
  'wheel',
  (e) => {
    const active = document.activeElement;
    if (active && active.tagName === 'INPUT' && active.type === 'number' && active === e.target) {
      active.blur();
    }
  },
  { passive: true }
);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
