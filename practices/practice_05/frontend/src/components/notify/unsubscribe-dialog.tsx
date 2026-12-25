import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

type UnsubscribeDialogProps = {
  name: string
  onConfirm: (name: string) => Promise<void>
  onClose: () => void
}

export function UnsubscribeDialog({ name, onConfirm, onClose }: UnsubscribeDialogProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const inFlightRef = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  async function confirm() {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setPending(true)
    setError('')
    try {
      await onConfirm(name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Неизвестная ошибка сервера.')
    } finally {
      inFlightRef.current = false
      setPending(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby="unsubscribe-title"
      aria-describedby="unsubscribe-description"
      aria-busy={pending}
      className="m-auto w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg backdrop:bg-black/40 backdrop:backdrop-blur-xs"
      onCancel={event => {
        event.preventDefault()
        if (!inFlightRef.current) onClose()
      }}
    >
      <h2 id="unsubscribe-title" className="text-base font-medium">Подтвердите отписку</h2>
      <p id="unsubscribe-description" className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
        Вы действительно хотите отписать пользователя {name}?
      </p>
      {error && (
        <Alert variant="destructive" className="mt-3">
          <AlertTitle>Не удалось отписать</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="-mx-4 -mb-4 mt-4 flex flex-col-reverse gap-2 border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Отмена</Button>
        <Button type="button" variant="destructive" disabled={pending} onClick={confirm}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {pending ? 'Отписываем…' : error ? 'Повторить' : 'Отписать'}
        </Button>
      </div>
    </dialog>
  )
}
