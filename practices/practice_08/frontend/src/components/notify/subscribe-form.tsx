import { useEffect, useId, useRef, useState } from 'react'
import { Loader2, RotateCw, TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'

type Status =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'server-error'; message: string }

type SubscribeFormProps = {
  onSubscribe: (name: string) => Promise<void>
  blocked: boolean
}

export function SubscribeForm({ onSubscribe, blocked }: SubscribeFormProps) {
  const [name, setName] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const inputRef = useRef<HTMLInputElement>(null)
  const inFlightRef = useRef(false)
  const refocusRef = useRef(false)
  const inputId = useId()
  const hintId = `${inputId}-hint`
  const errorId = `${inputId}-error`

  const isSubmitting = status.kind === 'submitting'

  useEffect(() => {
    if (!isSubmitting && refocusRef.current) {
      refocusRef.current = false
      inputRef.current?.focus()
    }
  }, [isSubmitting])

  async function submit(value: string) {
    if (inFlightRef.current || blocked) return
    inFlightRef.current = true
    setStatus({ kind: 'submitting' })
    try {
      await onSubscribe(value)
      setName('')
      setStatus({ kind: 'idle' })
      refocusRef.current = true
    } catch (error) {
      setStatus({
        kind: 'server-error',
        message: error instanceof Error ? error.message : 'Неизвестная ошибка сервера.',
      })
    } finally {
      inFlightRef.current = false
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlightRef.current || blocked) return
    const normalized = name.trim()
    if (!normalized) {
      setValidationError('Введите имя, чтобы оформить подписку.')
      inputRef.current?.focus()
      return
    }
    setValidationError(null)
    void submit(name)
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    setName(event.target.value)
    if (status.kind === 'server-error') setStatus({ kind: 'idle' })
    if (validationError && event.target.value.trim()) setValidationError(null)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Оформить подписку</CardTitle>
        <CardDescription>Укажите имя — и вы появитесь в списке подписчиков.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4" aria-busy={isSubmitting}>
          <div className="flex flex-col gap-2">
            <Label htmlFor={inputId}>Имя</Label>
            <Input
              ref={inputRef}
              id={inputId}
              name="name"
              autoComplete="name"
              placeholder="Например, Анна"
              value={name}
              onChange={handleChange}
              required
              disabled={isSubmitting || blocked}
              aria-invalid={validationError ? true : undefined}
              aria-describedby={validationError ? `${errorId} ${hintId}` : hintId}
              className="h-11 text-base transition-colors"
            />
            {validationError ? <p id={errorId} role="alert" className="text-sm text-destructive">{validationError}</p> : null}
            <p id={hintId} className="text-sm text-muted-foreground">
              Пробелы в начале и в конце имени не учитываются.
            </p>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting || blocked}
            className="h-11 w-full text-base transition-colors hover:bg-primary/90"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                Отправляем…
              </>
            ) : (
              'Подписаться'
            )}
          </Button>
        </form>

        {status.kind === 'server-error' ? (
          <Alert variant="destructive" role="alert" className="animate-in fade-in-0 slide-in-from-top-1">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>Не удалось подписаться</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <span>{status.message}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={blocked}
                onClick={() => void submit(name)}
              >
                <RotateCw aria-hidden="true" />
                Повторить попытку
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  )
}
