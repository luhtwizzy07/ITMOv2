/**
 * In-memory stand-in for the Notify Mini Python service.
 * Mirrors its contract so it can be swapped for real HTTP calls:
 *   GET    /subscribers         -> string[] (sorted, case-sensitive)
 *   POST   /subscribers {name}  -> { name, created }
 *   DELETE /subscribers/{name}  -> { name, removed }
 */

export type SubscribeResult = { name: string; created: boolean }
export type UnsubscribeResult = { name: string; removed: boolean }

const SEED = ['Анна Смирнова', 'Дмитрий Козлов', 'Мария Иванова', 'Игорь Петров']

const LARGE_SEED = [
  'Sergey',
  'sergey',
  'Alice',
  'bob',
  'Charlie Brown',
  'Анна Смирнова',
  'Борис Орлов',
  'Вера Лебедева',
  'Галина Соколова',
  'Дмитрий Козлов',
  'Елена Новикова',
  'Жанна Фёдорова',
  'Игорь Петров',
  'Кирилл Морозов',
  'Мария Иванова',
  'Никита Волков',
  'Ольга Павлова',
  'Пётр Семёнов',
  'Роман Егоров',
  'Светлана Зайцева',
]

const NORMAL_DELAY_MS = 800
const SLOW_DELAY_MS = 3000

const state = {
  subscribers: new Set<string>(SEED),
  serverError: false,
  slow: false,
}

export class ServerError extends Error {
  constructor() {
    super('Сервер временно недоступен. Попробуйте ещё раз.')
    this.name = 'ServerError'
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

export function normalizeName(raw: string) {
  return raw.trim()
}

/** Same order as Python's sorted(): by code point, so uppercase precedes lowercase. */
export function sortNames(names: Iterable<string>) {
  return [...names].sort()
}

async function respond<T>(produce: () => T): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, state.slow ? SLOW_DELAY_MS : NORMAL_DELAY_MS))
  if (state.serverError) throw new ServerError()
  return produce()
}

export function fetchSubscribers(): Promise<string[]> {
  return respond(() => sortNames(state.subscribers))
}

export function createSubscriber(rawName: string): Promise<SubscribeResult> {
  const name = normalizeName(rawName)
  if (!name) return Promise.reject(new ValidationError('Имя не может быть пустым.'))
  return respond(() => {
    const created = !state.subscribers.has(name)
    state.subscribers.add(name)
    return { name, created }
  })
}

export function deleteSubscriber(name: string): Promise<UnsubscribeResult> {
  return respond(() => ({ name, removed: state.subscribers.delete(name) }))
}

export function setServerError(enabled: boolean) {
  state.serverError = enabled
}

export function setSlowResponses(enabled: boolean) {
  state.slow = enabled
}

export function clearSubscribers() {
  state.subscribers = new Set()
}

export function restoreSeed() {
  state.subscribers = new Set(SEED)
}

export function loadLargeSeed() {
  state.subscribers = new Set(LARGE_SEED)
}
