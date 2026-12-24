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
    await capture(page, 'dark-' + width)
    await page.getByRole('button', { name: 'Переключить тему' }).click()
    await expect(page.locator('html')).not.toHaveClass(/dark/)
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
