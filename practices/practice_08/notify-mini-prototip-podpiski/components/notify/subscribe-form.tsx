'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Loader2, RotateCw, TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { normalizeName } from '@/lib/mock-api'

type Status =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'server-error'; message: string; pendingName: string }

type SubscribeFormProps = {
  onSubscribe: (name: string) => Promise<unknown>
  /** True while the subscriber list is loading; submission waits for it. */
  blocked: boolean
  /** Changes whenever a demo scenario switches, clearing stale messages. */
  resetToken: number
}

export function SubscribeForm({ onSubscribe, blocked, resetToken }: SubscribeFormProps) {
  const [name, setName] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [seenResetToken, setSeenResetToken] = useState(resetToken)
  const inputRef = useRef<HTMLInputElement>(null)
  const inFlightRef = useRef(false)
  const refocusRef = useRef(false)
  const inputId = useId()
  const hintId = `${inputId}-hint`
  const errorId = `${inputId}-error`

  const isSubmitting = status.kind === 'submitting'

  if (seenResetToken !== resetToken) {
    setSeenResetToken(resetToken)
    setValidationError(null)
    if (status.kind === 'server-error') setStatus({ kind: 'idle' })
  }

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
        pendingName: value,
      })
    } finally {
      inFlightRef.current = false
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlightRef.current || blocked) return
    const normalized = normalizeName(name)
    if (!normalized) {
      setValidationError('Введите имя, чтобы оформить подписку.')
      inputRef.current?.focus()
      return
    }
    setValidationError(null)
    void submit(normalized)
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    setName(event.target.value)
    if (validationError && normalizeName(event.target.value)) setValidationError(null)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Оформить подписку</CardTitle>
        <CardDescription>Укажите имя — и вы появитесь в списке подписчиков.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4" aria-busy={isSubmitting}>
          <Field data-invalid={validationError ? true : undefined}>
            <FieldLabel htmlFor={inputId}>Имя</FieldLabel>
            <Input
              ref={inputRef}
              id={inputId}
              name="name"
              autoComplete="name"
              placeholder="Например, Анна"
              value={name}
              onChange={handleChange}
              disabled={isSubmitting}
              aria-invalid={validationError ? true : undefined}
              aria-describedby={validationError ? `${errorId} ${hintId}` : hintId}
              className="h-11 text-base transition-colors"
            />
            {validationError ? <FieldError id={errorId}>{validationError}</FieldError> : null}
            <FieldDescription id={hintId}>
              Пробелы в начале и в конце имени не учитываются.
            </FieldDescription>
          </Field>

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
                onClick={() => void submit(status.pendingName)}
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
