import { expect, it, vi } from 'vitest'
import { listSubscribers, subscribe, unsubscribe, exportSubscribers } from './subscribers'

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

it.each(['text/plain', 'text/plain; charset=utf-8'])('exports exact bytes with %s', async type => {
  const bytes = new TextEncoder().encode('Анна\n')
  const response = new Response(bytes, { headers: { 'Content-Type': type } })
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  const blob = await exportSubscribers()
  expect(Array.from(new Uint8Array(await blob!.arrayBuffer()))).toEqual(Array.from(bytes))
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/subscribers/export')
})

it('handles 204 before reading headers or body', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 204 }))
  expect(await exportSubscribers()).toBeNull()
})

it.each([404, 405, 500, 201])('rejects status %i', async status => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('bad', { status })))
  await expect(exportSubscribers()).rejects.toThrow()
})

it.each([['application/json', '{}'], ['', 'data'], ['text/plain', '']])('rejects unexpected export %s %s', async (type, body) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { headers: { 'Content-Type': type } })))
  await expect(exportSubscribers()).rejects.toThrow()
})

it('rejects network and body reading failures without retry', async () => {
  const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ status: 200, headers: new Headers({ 'Content-Type': 'text/plain' }), blob: () => Promise.reject(new Error('read')) })
  vi.stubGlobal('fetch', fetchMock)
  await expect(exportSubscribers()).rejects.toThrow()
  await expect(exportSubscribers()).rejects.toThrow()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
