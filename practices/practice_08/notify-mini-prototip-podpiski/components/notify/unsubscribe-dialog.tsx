'use client'

import { useRef, useState } from 'react'
import { Loader2, TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

type UnsubscribeDialogProps = {
  name: string | null
  open: boolean
  finalFocus: React.RefObject<HTMLElement | null>
  onConfirm: (name: string) => Promise<void>
  onClose: () => void
}

export function UnsubscribeDialog({ name, open, finalFocus, onConfirm, onClose }: UnsubscribeDialogProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlightRef = useRef(false)

  async function confirm() {
    if (!name || inFlightRef.current) return
    inFlightRef.current = true
    setPending(true)
    setError(null)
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
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !inFlightRef.current) {
          setError(null)
          onClose()
        }
      }}
    >
      <AlertDialogContent finalFocus={finalFocus} aria-busy={pending}>
        <AlertDialogHeader>
          <AlertDialogTitle>Подтвердите отписку</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            {`Вы действительно хотите отписать пользователя ${name ?? ''}?`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error ? (
          <Alert variant="destructive" role="alert" className="animate-in fade-in-0">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>Не удалось отписать</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Отмена</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            aria-disabled={pending}
            onClick={() => void confirm()}
          >
            {pending ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                Отписываем…
              </>
            ) : error ? (
              'Повторить'
            ) : (
              'Отписать'
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
