import { type ReactNode } from 'react'

export function Modal(props: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="overlay">
      <div className="modal" role="dialog" aria-modal="true" aria-label={props.title}>
        <header>
          <h2>{props.title}</h2>
          <button onClick={props.onClose}>סגור ✕</button>
        </header>
        {props.children}
      </div>
    </div>
  )
}

export interface ConfirmOptions {
  title: string
  message: string
  ok: string
  danger?: boolean
  action: () => unknown
}

export function Confirm({ options, onClose }: { options: ConfirmOptions; onClose: () => void }) {
  return (
    <Modal title={options.title} onClose={onClose}>
      <p>{options.message}</p>
      <div className="actions">
        <button
          className={options.danger ? 'danger' : 'primary'}
          onClick={async () => {
            onClose()
            await options.action()
          }}
        >
          {options.ok}
        </button>
        <button onClick={onClose}>ביטול</button>
      </div>
    </Modal>
  )
}
