import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const Icon = dark ? Moon : Sun

  return (
    <Button
      type="button"
      variant="outline"
      size="icon-lg"
      title={dark ? 'Включить светлую тему' : 'Включить тёмную тему'}
      aria-label="Переключить тему"
      aria-pressed={dark}
      onClick={() => {
        document.documentElement.classList.toggle('dark', !dark)
        setDark(!dark)
      }}
      className="rounded-full"
    >
      <Icon className="size-5" aria-hidden="true" />
    </Button>
  )
}
