'use client'

import { useRef, useState } from 'react'
import useSWR from 'swr'
import { Bell } from 'lucide-react'
import { toast } from 'sonner'
import {
  clearSubscribers,
  createSubscriber,
  deleteSubscriber,
  fetchSubscribers,
  loadLargeSeed,
  restoreSeed,
  setServerError,
  setSlowResponses,
  sortNames,
} from '@/lib/mock-api'
import { DemoControls } from './demo-controls'
import { SubscribeForm } from './subscribe-form'
import { SubscriberList } from './subscriber-list'
import { ThemeToggle } from './theme-toggle'
import { UnsubscribeDialog } from './unsubscribe-dialog'

const REMOVE_ANIMATION_MS = 200

export function NotifyApp() {
  const { data, error, isLoading, isValidating, mutate } = useSWR<string[], Error>(
    'subscribers',
    fetchSubscribers,
    { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false },
  )
  const [serverError, setServerErrorState] = useState(false)
  const [slow, setSlowState] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [resetToken, setResetToken] = useState(0)
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set())
  const [dialog, setDialog] = useState<{ name: string | null; open: boolean }>({
    name: null,
    open: false,
  })
  const searchRef = useRef<HTMLInputElement>(null)
  const listRegionRef = useRef<HTMLDivElement>(null)
  const finalFocusRef = useRef<HTMLElement | null>(null)

  const listLoading = isLoading || (isValidating && !data)

  async function handleSubscribe(name: string) {
    setSubmitting(true)
    try {
      const result = await createSubscriber(name)
      if (result.created) {
        await mutate((current) => sortNames(new Set([...(current ?? []), result.name])), {
          revalidate: false,
        })
        toast.success('Подписка оформлена', {
          description: `${result.name} добавлен в список подписчиков.`,
        })
      } else {
        toast.success('Вы уже подписаны', {
          description: `${result.name} уже есть в списке — повторная запись не создана.`,
        })
      }
      return result
    } finally {
      setSubmitting(false)
    }
  }

  function requestUnsubscribe(name: string, trigger: HTMLElement) {
    finalFocusRef.current = trigger
    setDialog({ name, open: true })
  }

  async function confirmUnsubscribe(name: string) {
    await deleteSubscriber(name)
    const remaining = (data ?? []).filter((n) => n !== name).length
    finalFocusRef.current = remaining > 0 ? searchRef.current : listRegionRef.current
    setDialog((current) => ({ ...current, open: false }))
    setRemoving((current) => new Set(current).add(name))
    toast.success('Подписка отменена', { description: `${name} больше не получает уведомления.` })
    window.setTimeout(() => {
      void mutate((current) => (current ?? []).filter((n) => n !== name), { revalidate: false })
      setRemoving((current) => {
        const next = new Set(current)
        next.delete(name)
        return next
      })
    }, REMOVE_ANIMATION_MS)
  }

  function switchScenario(apply: () => void, reload: boolean) {
    apply()
    setResetToken((token) => token + 1)
    if (reload) void mutate(undefined, { revalidate: true })
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6 md:py-16">
      <header className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Bell className="size-5" aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Notify Mini</h1>
          </div>
          <p className="max-w-xl leading-relaxed text-muted-foreground text-pretty">
            Простой сервис подписки на уведомления: укажите своё имя, чтобы подписаться, и
            посмотрите, кто уже с нами.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <SubscribeForm onSubscribe={handleSubscribe} blocked={listLoading} resetToken={resetToken} />
        <div ref={listRegionRef} tabIndex={-1} className="min-w-0 rounded-xl outline-none">
          <SubscriberList
            ref={searchRef}
            subscribers={data}
            isLoading={listLoading}
            error={error}
            removing={removing}
            onRetry={() => void mutate()}
            onRequestUnsubscribe={requestUnsubscribe}
          />
        </div>
      </div>

      <DemoControls
        serverError={serverError}
        slow={slow}
        busy={submitting || listLoading}
        onServerErrorChange={(enabled) =>
          switchScenario(() => {
            setServerError(enabled)
            setServerErrorState(enabled)
          }, false)
        }
        onSlowChange={(enabled) =>
          switchScenario(() => {
            setSlowResponses(enabled)
            setSlowState(enabled)
          }, false)
        }
        onClear={() => switchScenario(clearSubscribers, true)}
        onRestore={() => switchScenario(restoreSeed, true)}
        onLoadLarge={() => switchScenario(loadLargeSeed, true)}
      />

      <UnsubscribeDialog
        name={dialog.name}
        open={dialog.open}
        finalFocus={finalFocusRef}
        onConfirm={confirmUnsubscribe}
        onClose={() => setDialog((current) => ({ ...current, open: false }))}
      />
    </main>
  )
}
