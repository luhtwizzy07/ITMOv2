export interface SubscriberList {
  subscribers: string[]
}

export interface Subscription extends SubscriberList {
  subscribed: true
}

export interface Unsubscription extends SubscriberList {
  unsubscribed: boolean
}

const RETRY = 'Не удалось выполнить запрос. Попробуйте ещё раз.'

function isObject(data: unknown): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null
}

function isSubscriberList(data: unknown): data is string[] {
  return Array.isArray(data) && data.every(name => typeof name === 'string')
}

async function request(path: string, init?: RequestInit) {
  let response: Response
  let data: unknown
  try {
    response = await fetch(path, init)
    data = await response.json()
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new Error(RETRY, { cause: error })
  }

  if (!response.ok) {
    if (response.status >= 400 && response.status < 500 && isObject(data)
      && isObject(data.error) && typeof data.error.message === 'string'
      && data.error.message.trim()) {
      throw new Error(data.error.message)
    }
    throw new Error(RETRY)
  }
  if (!isObject(data) || !isSubscriberList(data.subscribers)) {
    throw new Error(RETRY)
  }
  return { data, subscribers: data.subscribers }
}

function post(path: string, name: string) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export async function listSubscribers(signal?: AbortSignal): Promise<SubscriberList> {
  const { subscribers } = await request('/api/subscribers', { signal })
  return { subscribers }
}

export async function subscribe(name: string): Promise<Subscription> {
  const { data, subscribers } = await post('/api/subscribers', name)
  if (data.subscribed !== true) throw new Error(RETRY)
  return { subscribed: true, subscribers }
}

export async function unsubscribe(name: string): Promise<Unsubscription> {
  const { data, subscribers } = await post('/api/unsubscribe', name)
  if (typeof data.unsubscribed !== 'boolean') throw new Error(RETRY)
  return { unsubscribed: data.unsubscribed, subscribers }
}

export async function exportSubscribers(): Promise<Blob | null> {
  const response = await fetch('/api/subscribers/export')
  if (response.status === 204) return null
  const type = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()
  if (response.status !== 200 || type !== 'text/plain') throw new Error(RETRY)
  const file = await response.blob()
  if (!file.size) throw new Error(RETRY)
  return file
}
