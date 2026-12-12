import { useRef, useState } from 'react'

export function FileButton(props: {
  label: string
  accept: string
  className?: string
  onFile: (file: File) => Promise<unknown>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  return (
    <>
      <button className={props.className} onClick={() => input.current?.click()}>{props.label}</button>
      <input
        ref={input}
        type="file"
        accept={props.accept}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          setError('')
          try {
            await props.onFile(file)
          } catch (err) {
            setError((err as Error).message)
          }
        }}
      />
      {error && <p className="error">{error}</p>}
    </>
  )
}
