import { useSyncExternalStore } from 'react'

type Status = 'idle' | 'saved' | 'error'

let status: Status = 'idle'
const listeners = new Set<() => void>()

function set(next: Status) {
  status = next
  listeners.forEach((l) => l())
}

/** עוטף כל כתיבה למסד, כדי להציג "נשמר" או התראה על כשלון */
export async function saving<T>(operation: Promise<T>): Promise<T> {
  try {
    const result = await operation
    set('saved')
    return result
  } catch (error) {
    console.error(error)
    set('error')
    throw error
  }
}

export const useSaveStatus = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => status,
  )
