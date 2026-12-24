const AVATAR_HUES = [252, 160, 35, 300, 85, 200, 350, 125]

function hueFor(name: string) {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return AVATAR_HUES[hash % AVATAR_HUES.length]
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toLocaleUpperCase('ru-RU'))
    .join('')
}

export function SubscriberAvatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ '--avatar-hue': hueFor(name) } as React.CSSProperties}
      className="avatar-tone flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
    >
      {initials(name)}
    </span>
  )
}
