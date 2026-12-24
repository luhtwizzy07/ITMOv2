'use client'

import { forwardRef, useRef, useState } from 'react'
import { RotateCw, Search, SearchX, ServerCrash, Trash2, Users, X } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { pluralizeSubscribers } from '@/lib/plural'
import { SubscriberAvatar } from './subscriber-avatar'

type SubscriberListProps = {
  subscribers: string[] | undefined
  isLoading: boolean
  error: Error | undefined
  removing: ReadonlySet<string>
  onRetry: () => void
  onRequestUnsubscribe: (name: string, trigger: HTMLElement) => void
}

export const SubscriberList = forwardRef<HTMLInputElement, SubscriberListProps>(
  function SubscriberList(
    { subscribers, isLoading, error, removing, onRetry, onRequestUnsubscribe },
    searchRef,
  ) {
    const [query, setQuery] = useState('')
    const localSearchRef = useRef<HTMLInputElement | null>(null)

    const total = subscribers?.length ?? 0
    const showSkeleton = isLoading && !subscribers
    const needle = query.trim().toLocaleLowerCase('ru-RU')
    const visible = needle
      ? (subscribers ?? []).filter((name) => name.toLocaleLowerCase('ru-RU').includes(needle))
      : (subscribers ?? [])

    function setSearchNode(node: HTMLInputElement | null) {
      localSearchRef.current = node
      if (typeof searchRef === 'function') searchRef(node)
      else if (searchRef) searchRef.current = node
    }

    function resetSearch() {
      setQuery('')
      localSearchRef.current?.focus()
    }

    return (
      <Card aria-busy={isLoading} className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle className="text-lg" id="subscribers-heading">
            Подписчики
          </CardTitle>
          <Badge variant="secondary" className="h-7 px-3 text-sm tabular-nums" aria-live="polite">
            {showSkeleton || (error && !subscribers) ? '—' : `${total} ${pluralizeSubscribers(total)}`}
          </Badge>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error && !isLoading ? (
            <Alert variant="destructive" role="alert" className="animate-in fade-in-0">
              <ServerCrash aria-hidden="true" />
              <AlertTitle>Не удалось загрузить список</AlertTitle>
              <AlertDescription className="flex flex-col items-start gap-3">
                <span>{error.message}</span>
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                  <RotateCw aria-hidden="true" />
                  Повторить попытку
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}

          {showSkeleton ? (
            <div className="flex flex-col gap-3">
              <span className="sr-only">Загружаем список подписчиков…</span>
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
                <InputGroup className="h-10">
                  <InputGroupAddon>
                    <Search aria-hidden="true" />
                  </InputGroupAddon>
                  <InputGroupInput
                    ref={setSearchNode}
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && query) {
                        event.preventDefault()
                        setQuery('')
                      }
                    }}
                    placeholder="Поиск по имени"
                    aria-label="Поиск подписчиков"
                    className="[&::-webkit-search-cancel-button]:hidden"
                  />
                  {query ? (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton size="icon-xs" aria-label="Очистить поиск" onClick={resetSearch}>
                        <X aria-hidden="true" />
                      </InputGroupButton>
                    </InputGroupAddon>
                  ) : null}
                </InputGroup>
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
                  <p className="max-w-xs break-words text-sm leading-relaxed text-muted-foreground text-pretty">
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
                  {visible.map((name) => {
                    const isRemoving = removing.has(name)
                    return (
                      <li
                        key={name}
                        className={cn(
                          'group flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60',
                          'animate-in fade-in-0 slide-in-from-top-1 duration-300 motion-reduce:animate-none',
                          isRemoving &&
                            'pointer-events-none animate-out fade-out-0 slide-out-to-right-4 duration-200 [animation-fill-mode:forwards]',
                        )}
                      >
                        <SubscriberAvatar name={name} />
                        <span className="min-w-0 flex-1 truncate font-medium" title={name}>
                          {name}
                        </span>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Отписать ${name}`}
                                disabled={isRemoving || isLoading}
                                onClick={(event) => onRequestUnsubscribe(name, event.currentTarget)}
                                className="text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive"
                              />
                            }
                          >
                            <Trash2 aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent>Отписать</TooltipContent>
                        </Tooltip>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>
    )
  },
)
