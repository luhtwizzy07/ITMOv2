import { useEffect, useRef, useState } from 'react'
import { Bell, CircleCheck } from 'lucide-react'
import { listSubscribers, subscribe, unsubscribe, exportSubscribers } from '@/api/subscribers'
import { SubscribeForm } from '@/components/notify/subscribe-form'
import { SubscriberList } from '@/components/notify/subscriber-list'
import { ThemeToggle } from '@/components/notify/theme-toggle'
import { UnsubscribeDialog } from '@/components/notify/unsubscribe-dialog'

type ListState =
  | { status: 'loading' }
  | { status: 'ready'; names: string[] }
  | { status: 'error'; error: Error }

export function App() {
  const [list, setList] = useState<ListState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [removal, setRemoval] = useState<{ name: string; trigger: HTMLElement } | null>(null)
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const listRegion = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    listSubscribers(controller.signal).then(
      ({ subscribers }) => {
        if (!controller.signal.aborted) setList({ status: 'ready', names: subscribers })
      },
      (error: Error) => {
        if (!controller.signal.aborted) setList({ status: 'error', error })
      },
    )
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    if (!removal && restoreFocus.current) {
      restoreFocus.current.focus()
      restoreFocus.current = null
    }
  }, [removal])

  async function handleSubscribe(name: string) {
    setNotice('')
    setSubmitting(true)
    try {
      const result = await subscribe(name)
      setList({ status: 'ready', names: result.subscribers })
      setQuery('')
      setNotice('Подписка оформлена')
    } finally {
      setSubmitting(false)
    }
  }

  async function confirmUnsubscribe(name: string) {
    const result = await unsubscribe(name)
    setList({ status: 'ready', names: result.subscribers })
    if (!result.subscribers.length) setQuery('')
    restoreFocus.current = result.subscribers.length
      ? listRegion.current?.querySelector('input') ?? null
      : listRegion.current
    setRemoval(null)
    setNotice(result.unsubscribed ? 'Подписка отменена' : 'Подписка уже отменена')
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
            Укажите своё имя, чтобы подписаться, и посмотрите, кто уже с нами.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <SubscribeForm onSubscribe={handleSubscribe} blocked={list.status !== 'ready' || !!removal} />
        <div ref={listRegion} tabIndex={-1} role="region" aria-labelledby="subscribers-heading" className="min-w-0 rounded-xl">
          <SubscriberList
            onExport={exportSubscribers}
            exportBlocked={submitting || !!removal}
            subscribers={list.status === 'ready' ? list.names : undefined}
            isLoading={list.status === 'loading'}
            error={list.status === 'error' ? list.error : undefined}
            query={query}
            setQuery={setQuery}
            blocked={submitting}
            onRetry={() => {
              setList({ status: 'loading' })
              setAttempt(n => n + 1)
            }}
            onRequestUnsubscribe={(name, trigger) => {
              setNotice('')
              setRemoval({ name, trigger })
            }}
          />
        </div>
      </div>

      {removal && (
        <UnsubscribeDialog
          name={removal.name}
          onConfirm={confirmUnsubscribe}
          onClose={() => {
            restoreFocus.current = removal.trigger
            setRemoval(null)
          }}
        />
      )}
      <div aria-live="polite" aria-atomic="true">
        {notice && (
          <div className="fixed top-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-xl border bg-popover px-4 py-3 text-sm whitespace-nowrap text-popover-foreground shadow-lg">
            <CircleCheck className="size-5 text-success" aria-hidden="true" />
            {notice}
          </div>
        )}
      </div>
    </main>
  )
}
