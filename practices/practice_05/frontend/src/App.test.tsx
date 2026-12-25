import { fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { App } from './App'

it('distinguishes a pending request from an empty list', async () => {
  const pending = Promise.withResolvers<Response>()
  vi.stubGlobal('fetch', vi.fn(() => pending.promise))
  render(<App />)
  expect(screen.getByRole('button', { name: 'Скачать TXT' })).toBeDisabled()
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем список')
  expect(screen.queryByText('Пока нет подписчиков')).not.toBeInTheDocument()
  pending.resolve(Response.json({ subscribers: [] }))
  expect(await screen.findByText('Пока нет подписчиков')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Скачать TXT' })).toBeDisabled()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

it('allows retry and displays names in server order as plain text', async () => {
  const names = ['<b>Ann</b>', 'Анна']
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: { code: 'internal_error', message: 'Сбой' } }, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ subscribers: names }))
  vi.stubGlobal('fetch', fetchMock)
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Попробуйте ещё раз')
  expect(screen.getByRole('button', { name: 'Скачать TXT' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }))
  const rows = await screen.findAllByRole('listitem')
  expect(rows.map((row, i) => within(row).getByText(names[i]!).textContent)).toEqual(names)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

function form() {
  const name = screen.getByRole('textbox', { name: 'Имя' }) as HTMLInputElement
  const send = screen.getByRole('button', { name: 'Подписаться' })
  const enterName = (value: string) => fireEvent.change(name, { target: { value } })
  return { name, send, enterName }
}

async function start(names: string[] = []) {
  const api = vi.fn().mockResolvedValueOnce(Response.json({ subscribers: names }))
  vi.stubGlobal('fetch', api)
  render(<App />)
  await waitFor(() => expect(form().send).toBeEnabled())
  return api
}

it.each(['', '   '])('rejects invalid input %j locally and lets the user correct it', async value => {
  const api = await start(['Игорь'])
  const { name, send, enterName } = form()
  enterName(value)
  fireEvent.click(send)
  expect(screen.getByRole('alert')).toHaveTextContent('Введите имя')
  expect(name).toHaveFocus()
  expect(name).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByText('Игорь')).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
  enterName('Ольга')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('subscribes from the empty state, clears the form and does not duplicate names', async () => {
  const api = await start()
  const { name, send, enterName } = form()
  for (const value of [' Анна ', 'Анна']) {
    api.mockResolvedValueOnce(Response.json({ subscribed: true, subscribers: ['Анна'] }))
    enterName(value)
    fireEvent.click(send)
    await waitFor(() => expect(name).toHaveValue(''))
    expect(name).toHaveFocus()
    expect(screen.getByText('Подписка оформлена')).toBeVisible()
    expect(screen.getByText('Анна')).toBeVisible()
    expect(screen.getByText('1 подписчик')).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  }
  expect(api.mock.calls.map(([url, opts]) => [url, opts.method ?? 'GET'])).toEqual([
    ['/api/subscribers', 'GET'], ['/api/subscribers', 'POST'], ['/api/subscribers', 'POST'],
  ])
})

it('blocks clicks and repeated submit events while a POST is pending', async () => {
  const api = await start(['Борис'])
  const pending = Promise.withResolvers<Response>()
  api.mockReturnValueOnce(pending.promise)
  const { name, send, enterName } = form()
  enterName('Анна')
  fireEvent.click(send)
  expect(send).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Скачать TXT' })).toBeDisabled()
  expect(send).toHaveTextContent('Отправляем')
  expect(name).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Отписать Борис' })).toBeDisabled()
  fireEvent.click(send)
  fireEvent.submit(name.form!)
  fireEvent.submit(name.form!)
  expect(api.mock.calls.filter(([, opts]) => opts.method === 'POST')).toHaveLength(1)
  pending.resolve(Response.json({ subscribed: true, subscribers: ['Анна', 'Борис'] }))
  expect(await screen.findByText('Анна')).toBeVisible()
  expect(send).toBeEnabled()
  expect(api).toHaveBeenCalledTimes(2)
})

it('keeps the name and list on a 500 and retries only on request', async () => {
  const api = await start(['Игорь'])
  api.mockResolvedValueOnce(Response.json({ error: { code: 'internal_error', message: 'Сбой' } }, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ subscribed: true, subscribers: ['Анна', 'Игорь'] }))
  const { name, send, enterName } = form()
  enterName(' Анна ')
  fireEvent.click(send)
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось подписаться')
  expect(name).toHaveValue(' Анна ')
  expect(screen.getByText('Игорь')).toBeVisible()
  expect(send).toBeEnabled()
  expect(api).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'Повторить попытку' }))
  expect(await screen.findByText('Анна')).toBeVisible()
  expect(api.mock.calls[2]![1].body).toBe(JSON.stringify({ name: ' Анна ' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('filters names locally, keeps the total and resets search after subscribing', async () => {
  const api = await start(['Анна', 'Игорь'])
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: 'НН' } })
  expect(screen.getByText('Анна')).toBeVisible()
  expect(screen.queryByText('Игорь')).not.toBeInTheDocument()
  expect(screen.getByText('2 подписчика')).toBeVisible()
  fireEvent.change(search, { target: { value: 'xyz' } })
  expect(screen.getByText('Подписчики не найдены')).toBeVisible()
  fireEvent.click(screen.getByText('Сбросить поиск'))
  expect(search).toHaveFocus()
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  expect(api).toHaveBeenCalledTimes(1)
  fireEvent.change(search, { target: { value: 'Анна' } })
  api.mockResolvedValueOnce(Response.json({ subscribed: true, subscribers: ['Анна', 'Игорь', 'Оля'] }))
  form().enterName('Оля')
  fireEvent.click(form().send)
  expect(await screen.findByText('Оля')).toBeVisible()
  expect(search).toHaveValue('')
})

it('cancels without a request, retries failed removal and prevents double confirmation', async () => {
  const api = await start(['Анна'])
  const remove = screen.getByRole('button', { name: 'Отписать Анна' })
  fireEvent.click(remove)
  expect(screen.getByRole('button', { name: 'Скачать TXT' })).toBeDisabled()
  expect(screen.getByRole('alertdialog')).toHaveTextContent('Анна')
  fireEvent.click(screen.getByText('Отмена'))
  expect(screen.getByRole('button', { name: 'Скачать TXT' })).toBeEnabled()
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(remove).toHaveFocus()
  expect(api).toHaveBeenCalledTimes(1)

  const pending = Promise.withResolvers<Response>()
  api.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(pending.promise)
  fireEvent.click(remove)
  fireEvent.click(screen.getByText('Отписать'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось отписать')
  expect(screen.getByText('Анна')).toBeVisible()
  const retry = screen.getByText('Повторить')
  fireEvent.click(retry)
  fireEvent.click(retry)
  expect(screen.getByText('Отписываем…')).toBeDisabled()
  expect(api).toHaveBeenCalledTimes(3)
  pending.resolve(Response.json({ unsubscribed: true, subscribers: [] }))
  expect(await screen.findByText('Пока нет подписчиков')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Скачать TXT' })).toBeDisabled()
  expect(screen.getByRole('region')).toHaveFocus()
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})

it('switches themes in both directions', async () => {
  await start()
  const toggle = screen.getByRole('button', { name: 'Переключить тему' })
  const before = document.documentElement.classList.contains('dark')
  fireEvent.click(toggle)
  expect(document.documentElement.classList.contains('dark')).toBe(!before)
  fireEvent.click(toggle)
  expect(document.documentElement.classList.contains('dark')).toBe(before)
})

function downloads() {
  const create = vi.fn(() => 'blob:test')
  const revoke = vi.fn()
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }))
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  return { create, revoke, click }
}

it('exports despite search, prevents repeats, preserves inputs and releases the URL', async () => {
  const api = await start(['Анна'])
  const d = downloads()
  try {
    form().enterName('Не отправлено')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'xyz' } })
    const pending = Promise.withResolvers<Response>()
    api.mockReturnValueOnce(pending.promise)
    const button = screen.getByRole('button', { name: 'Скачать TXT' })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(button).toBeDisabled()
    expect(button).toHaveTextContent('Скачиваем')
    expect(api).toHaveBeenCalledTimes(2)
    pending.resolve(new Response('Анна\n', { headers: { 'Content-Type': 'text/plain' } }))
    await waitFor(() => expect(d.click).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(d.revoke).toHaveBeenCalledWith('blob:test'))
    expect(form().name).toHaveValue('Не отправлено')
    expect(screen.getByRole('searchbox')).toHaveValue('xyz')
    expect(button).toBeEnabled()
  } finally { d.click.mockRestore() }
})

it('blocks export on an empty list', async () => {
  await start()
  const button = screen.getByRole('button', { name: 'Скачать TXT' })
  expect(button).toBeDisabled()
})

it('shows 204 without changing the stale list', async () => {
  const api = await start(['Анна'])
  api.mockResolvedValueOnce(new Response(null, { status: 204 }))
  fireEvent.click(screen.getByRole('button', { name: 'Скачать TXT' }))
  expect(await screen.findByText('Нет подписчиков для экспорта')).toBeVisible()
  expect(screen.getByText('Анна')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Скачать TXT' })).toBeEnabled()
})

it.each([404, 405, 500, 200])('offers manual retry after export error %i', async status => {
  const api = await start(['Анна'])
  const d = downloads()
  try {
    api.mockResolvedValueOnce(Response.json({ error: {} }, { status }))
      .mockResolvedValueOnce(new Response('Анна\n', { headers: { 'Content-Type': 'text/plain' } }))
    fireEvent.click(screen.getByRole('button', { name: 'Скачать TXT' }))
    expect(await screen.findByText('Не удалось скачать список подписчиков')).toBeVisible()
    expect(api).toHaveBeenCalledTimes(2)
    expect(d.click).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('region')).getByRole('button', { name: 'Повторить попытку' }))
    await waitFor(() => expect(d.click).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Не удалось скачать список подписчиков')).not.toBeInTheDocument()
  } finally { d.click.mockRestore() }
})

it('recovers from a download activation failure and cleans up', async () => {
  const api = await start(['Анна'])
  const d = downloads()
  try {
    api.mockImplementation(() => Promise.resolve(new Response('Анна\n', { headers: { 'Content-Type': 'text/plain' } })))
    d.click.mockImplementationOnce(() => { throw new Error('download') })
    fireEvent.click(screen.getByRole('button', { name: 'Скачать TXT' }))
    expect(await screen.findByText('Не удалось скачать список подписчиков')).toBeVisible()
    await waitFor(() => expect(d.revoke).toHaveBeenCalledTimes(1))
    expect(document.querySelector('a[download]')).toBeNull()
    fireEvent.click(within(screen.getByRole('region')).getByRole('button', { name: 'Повторить попытку' }))
    await waitFor(() => expect(d.click).toHaveBeenCalledTimes(2))
  } finally { d.click.mockRestore() }
})

it.each(['network', 'empty'])('reports %s export failure', async mode => {
  const api = await start(['Анна'])
  if (mode === 'network') api.mockRejectedValueOnce(new Error('offline'))
  else api.mockResolvedValueOnce(new Response('', { headers: { 'Content-Type': 'text/plain' } }))
  fireEvent.click(screen.getByRole('button', { name: 'Скачать TXT' }))
  expect(await screen.findByText('Не удалось скачать список подписчиков')).toBeVisible()
  expect(api).toHaveBeenCalledTimes(2)
})
