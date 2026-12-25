import { expect, test, type Page } from '@playwright/test'

const endpoint = '/api/subscribers'
const field = (page: Page) => page.getByRole('textbox', { name: 'Имя' })
const submit = (page: Page) => page.getByRole('button', { name: 'Подписаться', exact: true })
const row = (page: Page, name: string) => page.getByRole('listitem').getByText(name, { exact: true })

async function capture(page: Page, name: string) {
  if (process.env.CAPTURE === '1') {
    await page.screenshot({ path: '../screenshots/' + name + '.png', fullPage: true, animations: 'disabled' })
  }
}

test('подписка с клавиатуры, обновление, повторное имя и отписка через Python API', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Пока нет подписчиков')).toBeVisible()
  await capture(page, 'empty')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Переключить тему' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(field(page)).toBeFocused()
  await field(page).press('Enter')
  await expect(page.getByRole('alert')).toContainText('Введите имя')
  await capture(page, 'validation')
  for (const name of [' Анна ', 'Анна']) {
    await field(page).fill(name)
    await field(page).press('Enter')
    await expect(page.getByText('Подписка оформлена')).toBeVisible()
    await expect(field(page)).toHaveValue('')
    await expect(field(page)).toBeFocused()
    await expect(row(page, 'Анна')).toBeVisible()
    await expect(page.getByRole('listitem')).toHaveCount(1)
    await capture(page, 'success')
    await page.reload()
    await expect(row(page, 'Анна')).toBeVisible()
  }
  const remove = page.getByRole('button', { name: 'Отписать Анна' })
  const dialog = page.getByRole('alertdialog')
  await remove.click()
  await expect(dialog).toContainText('Анна')
  await capture(page, 'dialog')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(remove).toBeFocused()
  await remove.click()
  await dialog.getByRole('button', { name: 'Отписать' }).click()
  await expect(page.getByText('Пока нет подписчиков')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Пока нет подписчиков')).toBeVisible()
})

test('двойной клик и повторный Enter во время отправки создают только один POST', async ({ page }) => {
  let posts = 0
  const gate = Promise.withResolvers<void>()
  await page.route('**' + endpoint, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { subscribers: [] } })
    posts++
    await gate.promise
    await route.fulfill({ json: { subscribed: true, subscribers: ['Анна'] } })
  })
  await page.goto('/')
  await field(page).fill('Анна')
  const box = await submit(page).boundingBox()
  if (!box) throw new Error('Кнопка подписки не видна')
  try {
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Отправляем…' })).toBeDisabled()
    await expect(field(page)).toBeDisabled()
    await expect.poll(() => posts).toBe(1)
    await capture(page, 'sending')
  } finally {
    gate.resolve()
  }
  await expect(row(page, 'Анна')).toBeVisible()
  expect(posts).toBe(1)
})

test('загрузка, сбой, сохранение исходного ввода и ручная повторная попытка', async ({ page }) => {
  let retry = false
  const gate = Promise.withResolvers<void>()
  await page.route('**' + endpoint, async route => {
    if (route.request().method() === 'GET') {
      await gate.promise
      return route.fulfill({ json: { subscribers: ['Игорь'] } })
    }
    if (retry) return route.fulfill({ json: { subscribed: true, subscribers: ['Анна', 'Игорь'] } })
    retry = true
    await route.fulfill({ status: 500, json: { error: { code: 'internal_error', message: 'Сбой' } } })
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  try {
    await expect(page.getByRole('status')).toContainText('Загружаем')
    await expect(submit(page)).toBeDisabled()
    await capture(page, 'loading')
  } finally {
    gate.resolve()
  }
  await field(page).fill(' Анна ')
  await submit(page).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подписаться')
  await expect(field(page)).toHaveValue(' Анна ')
  await expect(row(page, 'Игорь')).toBeVisible()
  await capture(page, 'error')
  await page.getByRole('button', { name: 'Повторить попытку' }).click()
  await expect(row(page, 'Анна')).toBeVisible()
})

for (const width of [375, 768, 1440]) {
  test('поиск, смена темы и ширина ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const subscribers = ['Анна Смирнова', 'Дмитрий Козлов', 'Игорь Петров', 'Мария Иванова', 'Я'.repeat(150)]
    await page.route('**' + endpoint, route => route.fulfill({ json: { subscribers } }))
    await page.goto('/')
    await expect(page.getByRole('listitem')).toHaveCount(5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await expect(page.getByRole('button', { name: 'Скачать TXT' })).toBeVisible()
    await capture(page, 'dark-' + width)
    await page.getByRole('button', { name: 'Переключить тему' }).click()
    await expect(page.locator('html')).not.toHaveClass(/dark/)
    await expect(page.getByRole('button', { name: 'Скачать TXT' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await capture(page, 'light-' + width)
    const search = page.getByRole('searchbox')
    await search.fill('СМиР')
    await expect(page.getByRole('listitem')).toHaveCount(1)
    await expect(row(page, 'Анна Смирнова')).toBeVisible()
    await search.fill('Нет такого имени')
    await expect(page.getByText('Подписчики не найдены')).toBeVisible()
    await page.getByRole('button', { name: 'Сбросить поиск' }).click()
    await expect(page.getByRole('listitem')).toHaveCount(5)
  })
}

test('экспорт с реальным API сохраняет точные байты во всех режимах поиска', async ({ page, request }) => {
  const names = ['Ольга', 'Анна', 'Игорь']
  try {
    for (const name of names) await request.post(endpoint, { data: { name } })
    await page.goto('/')
    await expect(page.getByRole('listitem')).toHaveCount(3)
    await field(page).fill('Черновик')
    for (const query of ['', 'Анна', 'xyz']) {
      await page.getByRole('searchbox').fill(query)
      const download = page.waitForEvent('download')
      const button = page.getByRole('button', { name: 'Скачать TXT' })
      if (query) { await button.focus(); await button.press('Enter') } else await button.click()
      const file = await download
      expect(file.suggestedFilename()).toBe('subscribers.txt')
      const stream = await file.createReadStream()
      const chunks = []
      for await (const chunk of stream!) chunks.push(chunk)
      expect(Buffer.concat(chunks)).toEqual(Buffer.from('Анна\nИгорь\nОльга\n'))
      await expect(field(page)).toHaveValue('Черновик')
      await expect(page.getByRole('searchbox')).toHaveValue(query)
    }
  } finally {
    for (const name of names) await request.post('/api/unsubscribe', { data: { name } })
  }
})

test('204 сохраняет устаревший список без скачивания', async ({ page }) => {
  await page.route('**/api/subscribers', route => route.fulfill({ json: { subscribers: ['Анна'] } }))
  await page.route('**/api/subscribers/export', route => route.fulfill({ status: 204 }))
  let downloads = 0
  page.on('download', () => downloads++)
  await page.goto('/')
  await page.getByRole('button', { name: 'Скачать TXT' }).click()
  await expect(page.getByText('Нет подписчиков для экспорта')).toBeVisible()
  await expect(row(page, 'Анна')).toBeVisible()
  expect(downloads).toBe(0)
})

for (const status of [404, 405, 500, 200]) {
  test('ошибка экспорта ' + status + ' и ручной повтор', async ({ page }) => {
    await page.route('**/api/subscribers', route => route.fulfill({ json: { subscribers: ['Анна'] } }))
    let calls = 0
    await page.route('**/api/subscribers/export', route => {
      calls++
      return calls === 1 ? route.fulfill({ status, json: { error: {} } })
        : route.fulfill({ contentType: 'text/plain', body: 'Анна\n' })
    })
    let downloads = 0
    page.on('download', () => downloads++)
    await page.goto('/')
    await field(page).fill('Черновик')
    await page.getByRole('button', { name: 'Скачать TXT' }).click()
    await expect(page.getByText('Не удалось скачать список подписчиков')).toBeVisible()
    expect(downloads).toBe(0)
    expect(calls).toBe(1)
    const file = page.waitForEvent('download')
    await page.getByRole('region').getByRole('button', { name: 'Повторить попытку' }).click()
    await file
    expect(calls).toBe(2)
    await expect(field(page)).toHaveValue('Черновик')
  })
}

test('задержанный экспорт не дублируется и сохраняет специальные символы', async ({ page }) => {
  const bytes = Buffer.from('A\\nB\nA\\\\nB\nA\\rB\n' + 'Я'.repeat(150) + '\n')
  await page.route('**/api/subscribers', route => route.fulfill({ json: { subscribers: ['Анна'] } }))
  const gate = Promise.withResolvers<void>()
  let calls = 0
  await page.route('**/api/subscribers/export', async route => {
    calls++
    await gate.promise
    await route.fulfill({ contentType: 'text/plain', body: bytes })
  })
  await page.goto('/')
  const button = page.getByRole('button', { name: 'Скачать TXT' })
  await button.focus()
  await button.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Скачиваем…' })).toBeDisabled()
  await expect.poll(() => calls).toBe(1)
  const download = page.waitForEvent('download')
  gate.resolve()
  const stream = await (await download).createReadStream()
  const chunks = []
  for await (const chunk of stream!) chunks.push(chunk)
  expect(Buffer.concat(chunks)).toEqual(bytes)
})

for (const mode of ['network', 'empty']) {
  test('экспорт без скачивания при ' + mode, async ({ page }) => {
    await page.route('**/api/subscribers', route => route.fulfill({ json: { subscribers: ['Анна'] } }))
    await page.route('**/api/subscribers/export', route => mode === 'network'
      ? route.abort() : route.fulfill({ contentType: 'text/plain', body: '' }))
    let downloads = 0
    page.on('download', () => downloads++)
    await page.goto('/')
    await page.getByRole('button', { name: 'Скачать TXT' }).click()
    await expect(page.getByText('Не удалось скачать список подписчиков')).toBeVisible()
    expect(downloads).toBe(0)
  })
}

test('один подписчик скачивается как девять байт без BOM', async ({ page, request }) => {
  try {
    await request.post(endpoint, { data: { name: 'Анна' } })
    await page.goto('/')
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Скачать TXT' }).click()
    const file = await downloading
    const stream = await file.createReadStream()
    const chunks = []
    for await (const chunk of stream!) chunks.push(chunk)
    expect(Buffer.concat(chunks)).toEqual(Buffer.from('Анна\n'))
    expect(Buffer.concat(chunks).length).toBe(9)
  } finally { await request.post('/api/unsubscribe', { data: { name: 'Анна' } }) }
})

test('реальный сервер возвращает 204 после удаления в другой сессии', async ({ page, request }) => {
  await request.post(endpoint, { data: { name: 'Анна' } })
  try {
    await page.goto('/')
    await expect(row(page, 'Анна')).toBeVisible()
    await field(page).fill('Черновик')
    await page.getByRole('searchbox').fill('Анна')
    const theme = await page.locator('html').getAttribute('class')
    await request.post('/api/unsubscribe', { data: { name: 'Анна' } })
    let downloads = 0
    page.on('download', () => downloads++)
    await page.getByRole('button', { name: 'Скачать TXT' }).click()
    await expect(page.getByText('Нет подписчиков для экспорта')).toBeVisible()
    await expect(row(page, 'Анна')).toBeVisible()
    await expect(field(page)).toHaveValue('Черновик')
    await expect(page.getByRole('searchbox')).toHaveValue('Анна')
    expect(await page.locator('html').getAttribute('class')).toBe(theme)
    expect(downloads).toBe(0)
    await page.reload()
    await expect(page.getByRole('button', { name: 'Скачать TXT' })).toBeDisabled()
  } finally { await request.post('/api/unsubscribe', { data: { name: 'Анна' } }) }
})
