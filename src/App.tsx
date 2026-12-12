import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { startAutoBackup } from './cloud.ts'
import { CountScreen } from './components/CountScreen.tsx'
import { Welcome } from './components/Welcome.tsx'
import { getLines, getOpenCount } from './db/repo.ts'

let applyUpdate: (() => void) | undefined
let notifyUpdate = () => {}
const update = registerSW({
  onNeedRefresh() {
    applyUpdate = () => void update(true)
    notifyUpdate()
  },
})

export function App() {
  const [hasUpdate, setHasUpdate] = useState(Boolean(applyUpdate))
  useEffect(() => {
    notifyUpdate = () => setHasUpdate(true)
  }, [])

  useEffect(startAutoBackup, [])

  const data = useLiveQuery(async () => {
    const count = await getOpenCount()
    return { count, lines: count ? await getLines(count.countId) : [] }
  })

  if (!data) return <p className="welcome">טוען…</p>
  return (
    <>
      {hasUpdate && (
        <button className="update" onClick={() => applyUpdate?.()}>יש גרסה חדשה — לחץ לעדכון</button>
      )}
      {data.count ? <CountScreen count={data.count} lines={data.lines} /> : <Welcome />}
    </>
  )
}
