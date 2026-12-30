'use client'
import { useAction } from '@/lib/use-action'
import { Button, Field, Modal, Notice } from './form'

/** Asks for the reason some actions need, then runs `action(reason)`. */
export default function ReasonModal({ title, button, action, onClose }) {
  const [state, run] = useAction()
  function submit(event) {
    event.preventDefault()
    const reason = new FormData(event.currentTarget).get('reason').trim()
    run(() => action(reason))
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Notice>{state.error}</Notice>
        <Field label="Alasan">
          <textarea name="reason" required maxLength={300} rows={3} className="h-auto py-3" />
        </Field>
        <Button needsOnline type="submit" busy={state.busy}>
          {button}
        </Button>
      </form>
    </Modal>
  )
}
