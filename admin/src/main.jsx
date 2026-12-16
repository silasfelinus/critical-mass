import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from './lib/router'
import App from './App'
import OperatorLogin from './components/OperatorLogin'
import './index.css'

// Retired wildlife bookmarks (including old invite links) return to Funds.
// Discard query/hash data and always use the normal operator auth boundary.
if (/^\/k8(?:\/|$)/i.test(window.location.pathname)) {
  window.history.replaceState(null, '', '/')
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <OperatorLogin>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </OperatorLogin>
  </React.StrictMode>,
)
