import { useRef, useState, type PointerEvent, type ReactNode } from 'react'

const THRESHOLD = 96 // px à dépasser pour déclencher l'action

/**
 * Ligne « glisser vers la droite pour supprimer ».
 * Le défilement vertical reste naturel (touch-action: pan-y) ;
 * on ne prend la main que si le geste est nettement horizontal.
 */
export default function SwipeRow({
  children,
  onSwipe,
  label = 'Supprimer',
  bg = 'bg-card',
  className = '',
}: {
  children: ReactNode
  onSwipe: () => void
  label?: string
  bg?: string // fond de la ligne qui glisse (doit être opaque pour cacher la zone rouge)
  className?: string // ex : « rounded-2xl » quand la ligne est une carte
}) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; locked: boolean } | null>(null)
  const dxRef = useRef(0)

  const set = (v: number) => {
    dxRef.current = v
    setDx(v)
  }

  function down(e: PointerEvent<HTMLDivElement>) {
    start.current = { x: e.clientX, y: e.clientY, locked: false }
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const s = start.current
    if (!s) return
    const mx = e.clientX - s.x
    const my = e.clientY - s.y
    if (!s.locked) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
        start.current = null // geste vertical : on laisse défiler
        return
      }
      if (mx > 10 && mx > Math.abs(my)) {
        s.locked = true
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
      } else return
    }
    set(Math.max(0, mx))
  }

  function end() {
    const s = start.current
    start.current = null
    if (!s?.locked) return
    const trigger = dxRef.current >= THRESHOLD
    setDragging(false)
    set(0)
    if (trigger) onSwipe()
  }

  function cancel() {
    start.current = null
    setDragging(false)
    set(0)
  }

  const armed = dx >= THRESHOLD

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div
        className={`absolute inset-y-0 left-0 flex items-center overflow-hidden whitespace-nowrap px-4 text-sm font-medium text-white ${
          armed ? 'bg-neg' : 'bg-neg/70'
        }`}
        style={{ width: dx }}
        aria-hidden
      >
        {dx > 40 && label}
      </div>
      <div
        className={`relative ${bg}`}
        style={{
          transform: `translateX(${dx}px)`,
          transition: dragging ? 'none' : 'transform 150ms ease-out',
          touchAction: 'pan-y',
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={cancel}
      >
        {children}
      </div>
    </div>
  )
}
