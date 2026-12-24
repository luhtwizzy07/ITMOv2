import { expect, it, vi } from 'vitest'
import { listSubscribers, subscribe, unsubscribe } from './subscribers'

it('returns the updated list from POST without a second request', async () => {
  const body = { subscribed: true, subscribers: ['Ann'] }
  const fetchMock = vi.fn().mockResolvedValue(Response.json(body))
  vi.stubGlobal('fetch', fetchMock)
  await expect(subscribe(' Ann ')).resolves.toEqual(body)
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/subscribers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: ' Ann ' }),
  })
})

it.each([true, false])('accepts unsubscribed=%s', async unsubscribed => {
  const body = { unsubscribed, subscribers: [] }
  const fetchMock = vi.fn().mockResolvedValue(Response.json(body))
  vi.stubGlobal('fetch', fetchMock)
  await expect(unsubscribe('Ann')).resolves.toEqual(body)
  expect(fetchMock).toHaveBeenCalledWith('/api/unsubscribe', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ name: 'Ann' }),
  }))
})

it('surfaces the validation message from the server', async () => {
  const error = { code: 'empty_name', message: 'Имя не должно быть пустым' }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error }, { status: 400 })))
  await expect(subscribe(' ')).rejects.toThrow(error.message)
})

it.each([null, {}, { subscribers: [3] }, { subscribers: null }])('rejects invalid data %j', async data => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(data)))
  await expect(listSubscribers()).rejects.toThrow('Попробуйте ещё раз')
})

it('requires a confirmation flag on a successful POST', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ subscribers: [] })))
  await expect(subscribe('Ann')).rejects.toThrow('Попробуйте ещё раз')
})

it('does not silently retry after a network error', async () => {
  const fetchMock = vi.fn().mockRejectedValue(new TypeError('offline'))
  vi.stubGlobal('fetch', fetchMock)
  await expect(subscribe('Ann')).rejects.toThrow('Попробуйте ещё раз')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
