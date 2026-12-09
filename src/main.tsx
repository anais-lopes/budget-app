import { createRoot } from 'react-dom/client'
import './index.css'
import './theme.css'
import App from './App'
import { seedIfEmpty } from './db'

seedIfEmpty()
  .catch((e) => console.error('Initialisation de la base impossible', e))
  .finally(() => createRoot(document.getElementById('root')!).render(<App />))
