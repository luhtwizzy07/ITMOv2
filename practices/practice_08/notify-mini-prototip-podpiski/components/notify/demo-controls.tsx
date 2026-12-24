'use client'

import { useId } from 'react'
import { ChevronDown, FlaskConical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

type DemoControlsProps = {
  serverError: boolean
  slow: boolean
  busy: boolean
  onServerErrorChange: (enabled: boolean) => void
  onSlowChange: (enabled: boolean) => void
  onClear: () => void
  onRestore: () => void
  onLoadLarge: () => void
}

export function DemoControls({
  serverError,
  slow,
  busy,
  onServerErrorChange,
  onSlowChange,
  onClear,
  onRestore,
  onLoadLarge,
}: DemoControlsProps) {
  const errorId = useId()
  const slowId = useId()

  return (
    <Collapsible className="rounded-xl border border-dashed bg-card/60">
      <CollapsibleTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className="group/demo h-auto w-full justify-between rounded-xl px-4 py-3 text-left"
          />
        }
      >
        <span className="flex items-center gap-2">
          <FlaskConical className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="text-sm font-semibold">Тестовые сценарии</span>
          {serverError || slow ? (
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
              активны
            </span>
          ) : null}
        </span>
        <ChevronDown
          className="size-4 text-muted-foreground transition-transform duration-200 group-aria-expanded/demo:rotate-180"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="flex flex-col gap-4 px-4 pt-1 pb-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Прототип работает на тестовых данных без настоящего API.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
            <div className="flex items-center gap-2">
              <Switch id={errorId} checked={serverError} onCheckedChange={onServerErrorChange} />
              <Label htmlFor={errorId}>Ошибка сервера</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id={slowId} checked={slow} onCheckedChange={onSlowChange} />
              <Label htmlFor={slowId}>Медленный ответ (3 с)</Label>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClear}>
              Пустой список
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRestore}>
              Тестовые данные
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onLoadLarge}>
              20 подписчиков
            </Button>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
