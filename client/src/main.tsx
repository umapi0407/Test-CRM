import { Profiler, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './context/AuthContext'
import { installFetchPerfMonitor, onReactRenderPerf } from './utils/perfMonitor'

installFetchPerfMonitor();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Profiler id="CRM_App_Root" onRender={onReactRenderPerf}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </Profiler>
  </StrictMode>,
)
