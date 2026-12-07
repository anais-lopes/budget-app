import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { seedIfEmpty } from './db'

seedIfEmpty().then(() => createRoot(document.getElementById('root')!).render(<App />))
