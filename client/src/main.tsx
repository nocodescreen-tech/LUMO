/// <reference types="vite/client" />
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './design-system/commercial.css'
// Shared commercial console primitives are required even on direct lazy-route entry.
import './pages/superadmin.css'

// Désactiver les logs en production pour une console propre
if (import.meta.env.PROD) {
  console.log = () => {};
  console.error = () => {};
  console.warn = () => {};
  console.debug = () => {};
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Le service worker est géré par vite-plugin-pwa
