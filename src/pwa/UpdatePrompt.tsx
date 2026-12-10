import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

// Fréquence de vérification d'une nouvelle version pendant que l'appli reste ouverte
const CHECK_INTERVAL = 60 * 60 * 1000 // 1 h

/**
 * Cycle de mise à jour :
 * 1. Le Service Worker vérifie régulièrement s'il existe une nouvelle version.
 * 2. Si oui, le nouveau SW télécharge les fichiers en arrière-plan puis se met en attente
 *    (l'appli en cours n'est pas interrompue).
 * 3. La bannière s'affiche à la prochaine ouverture (lancement ou retour sur l'appli).
 * 4. « Mettre à jour » active le nouveau SW et recharge la page.
 *    IndexedDB (comptes, dépenses, file de synchro) n'est jamais touché par cette opération.
 */
export default function UpdatePrompt() {
  const [visible, setVisible] = useState(false)
  const [updating, setUpdating] = useState(false)

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return
      const check = () => {
        if (registration.installing || !navigator.onLine) return
        registration.update().catch(() => {}) // hors ligne ou serveur injoignable : on réessaiera
      }
      setInterval(check, CHECK_INTERVAL)
      // Sur iPhone, une PWA est rarement fermée : on vérifie aussi à chaque retour dessus
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })

  // Une mise à jour déjà téléchargée lors d'une session précédente → on la propose dès le lancement
  useEffect(() => {
    navigator.serviceWorker?.getRegistration().then((r) => {
      if (r?.waiting) setVisible(true)
    })
  }, [])

  // Une mise à jour arrivée PENDANT l'utilisation → on attend la prochaine ouverture
  // (retour sur l'appli) pour ne pas interrompre une saisie en cours
  useEffect(() => {
    if (!needRefresh) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') setVisible(true)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [needRefresh])

  async function update() {
    setUpdating(true)
    // Active le nouveau SW puis recharge automatiquement la page
    await updateServiceWorker(true)
    // Filet de sécurité (certaines versions d'iOS ne rechargent pas toujours seules)
    setTimeout(() => window.location.reload(), 3000)
  }

  if (!visible || !needRefresh) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-50 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex max-w-2xl items-center gap-3 rounded-lg border border-stone-300 bg-white p-3 shadow-lg dark:border-stone-600 dark:bg-[#1c2d26]">
        <div className="min-w-0 flex-1">
          <div className="font-medium">Nouvelle version disponible</div>
          <div className="text-xs opacity-70">Tes données sont conservées.</div>
        </div>
        <button
          className="rounded-md border border-stone-300 px-3 py-2 font-medium dark:border-stone-600"
          onClick={() => setVisible(false)}
          disabled={updating}
        >
          Plus tard
        </button>
        <button
          className="rounded-md bg-emerald-700 px-3 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
          onClick={update}
          disabled={updating}
        >
          {updating ? 'Mise à jour…' : 'Mettre à jour'}
        </button>
      </div>
    </div>
  )
}
