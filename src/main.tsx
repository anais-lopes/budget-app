import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { seedIfEmpty } from './db'

// Demande au navigateur de ne jamais effacer IndexedDB automatiquement
// (sinon iOS peut vider le stockage d'une PWA peu utilisée).
navigator.storage?.persist?.().catch(() => {})

seedIfEmpty().then(() => createRoot(document.getElementById('root')!).render(<App />))
