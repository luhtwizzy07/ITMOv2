import { useRef, useState } from 'react'
import { RotateCw, Search, SearchX, ServerCrash, Trash2, Users, X } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { pluralizeSubscribers } from '@/lib/plural'
import { SubscriberAvatar } from './subscriber-avatar'

type SubscriberListProps = {
  exportBlocked: boolean
  onExport: () => Promise<Blob | null>
  subscribers: string[] | undefined
  isLoading: boolean
  error: Error | undefined
  blocked: boolean
  query: string
  setQuery: (value: string) => void
  onRetry: () => void
  onRequestUnsubscribe: (name: string, trigger: HTMLElement) => void
}

export function SubscriberList({
  exportBlocked, onExport, subscribers, isLoading, error, blocked, query, setQuery, onRetry, onRequestUnsubscribe,
}: SubscriberListProps) {
  const localSearchRef = useRef<HTMLInputElement | null>(null)

  const total = subscribers?.length ?? 0
  const showSkeleton = isLoading && !subscribers
  const needle = query.trim().toLocaleLowerCase('ru-RU')
  const visible = needle
    ? (subscribers ?? []).filter((name) => name.toLocaleLowerCase('ru-RU').includes(needle))
    : (subscribers ?? [])

  const [exportStatus, setExportStatus] = useState<'idle' | 'pending' | 'empty' | 'error'>('idle')
  const inFlightRef = useRef(false)

  const cannotExport = isLoading || !!error || !total || exportBlocked || exportStatus === 'pending'

  async function handleExport() {
    if (inFlightRef.current || cannotExport) return
    inFlightRef.current = true
    setExportStatus('pending')
    let url: string | undefined
    let link: HTMLAnchorElement | undefined
    try {
      const file = await onExport()
      if (!file) {
        setExportStatus('empty')
        return
      }
      url = URL.createObjectURL(file)
      link = document.createElement('a')
      link.href = url
      link.download = 'subscribers.txt'
      document.body.append(link)
      link.click()
      setExportStatus('idle')
    } catch {
      setExportStatus('error')
    } finally {
      link?.remove()
      if (url) {
        const downloadedUrl = url
        window.setTimeout(() => URL.revokeObjectURL(downloadedUrl), 0)
      }
      inFlightRef.current = false
    }
  }

  function resetSearch() {
    setQuery('')
    localSearchRef.current?.focus()
  }

  return (
    <Card aria-busy={isLoading} className="min-w-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-lg" id="subscribers-heading">
          Подписчики
        </CardTitle>
        <span className="inline-flex h-7 items-center rounded-full bg-secondary px-3 text-sm font-medium tabular-nums" aria-live="polite">
          {showSkeleton || (error && !subscribers) ? '—' : `${total} ${pluralizeSubscribers(total)}`}
        </span>
        <Button type="button" variant="outline" disabled={cannotExport} onClick={() => void handleExport()}>
          {exportStatus === 'pending' ? 'Скачиваем…' : 'Скачать TXT'}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {exportStatus === 'error' && (
          <Alert variant="destructive">
            <AlertTitle>Не удалось скачать список подписчиков</AlertTitle>
            <AlertDescription>
              <Button type="button" variant="outline" disabled={cannotExport} onClick={() => void handleExport()}>
                Повторить попытку
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {exportStatus === 'empty' && <p role="status">Нет подписчиков для экспорта</p>}
        {error && !isLoading ? (
          <Alert variant="destructive" role="alert" className="animate-in fade-in-0">
            <ServerCrash aria-hidden="true" />
            <AlertTitle>Не удалось загрузить список</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <span>{error.message}</span>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <RotateCw aria-hidden="true" />
                Повторить загрузку
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {showSkeleton ? (
          <div className="flex flex-col gap-3">
            <span role="status" className="sr-only">Загружаем список подписчиков…</span>
            <Skeleton className="h-9 w-full rounded-lg" />
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 py-1">
                <Skeleton className="size-10 rounded-full" />
                <Skeleton className="h-4 w-2/5" />
              </div>
            ))}
          </div>
        ) : subscribers && total === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center animate-in fade-in-0">
            <div className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <Users className="size-6" aria-hidden="true" />
            </div>
            <p className="font-medium">Пока нет подписчиков</p>
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground text-pretty">
              Станьте первым — введите имя в форме и нажмите «Подписаться».
            </p>
          </div>
        ) : subscribers ? (
          <>
            <div className="flex flex-col gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  ref={localSearchRef}
                  type="search"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Escape' && query) {
                      event.preventDefault()
                      setQuery('')
                    }
                  }}
                  placeholder="Поиск по имени"
                  aria-label="Поиск подписчиков"
                  className="h-10 px-9 [&::-webkit-search-cancel-button]:hidden"
                />
                {query && (
                  <Button type="button" className="absolute top-1 right-1" variant="ghost" size="icon"
                    aria-label="Очистить поиск" onClick={resetSearch}>
                    <X aria-hidden="true" />
                  </Button>
                )}
              </div>
              <p className="sr-only" aria-live="polite">
                {needle ? `Найдено: ${visible.length} из ${total}` : ''}
              </p>
            </div>

            {visible.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center animate-in fade-in-0">
                <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <SearchX className="size-6" aria-hidden="true" />
                </div>
                <p className="font-medium">Подписчики не найдены</p>
                <p className="max-w-full [overflow-wrap:anywhere] text-sm leading-relaxed text-muted-foreground text-pretty">
                  {`По запросу «${query.trim()}» никого нет.`}
                </p>
                <Button type="button" variant="outline" size="sm" onClick={resetSearch}>
                  Сбросить поиск
                </Button>
              </div>
            ) : (
              <ul
                aria-labelledby="subscribers-heading"
                className="-mx-2 flex max-h-96 flex-col gap-0.5 overflow-y-auto overscroll-contain px-2"
              >
                {visible.map(name => (
                  <li
                    key={name}
                    className="flex shrink-0 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60 motion-safe:animate-in motion-safe:fade-in-0"
                  >
                    <SubscriberAvatar name={name} />
                    <span className="min-w-0 flex-1 truncate font-medium" title={name}>{name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Отписать"
                      aria-label={`Отписать ${name}`}
                      disabled={blocked}
                      onClick={event => onRequestUnsubscribe(name, event.currentTarget)}
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive"
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}
