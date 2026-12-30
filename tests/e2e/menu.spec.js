import { expect, test } from '@playwright/test'
import { INPUT, MENU, ROUTES } from '../../src/lib/menu.js'

const nav = (page) => page.getByRole('navigation', { name: 'Menu utama' })

// One browser session per half keeps the run short. Soft checks still report every failing route.
const routes = Object.entries(ROUTES)
for (const half of [0, 1]) {
  test(`UT-31 UT-30 UI-2 bottom menu on every route at 360 px, part ${half + 1}`, async ({ page }) => {
    for (const [path, { title }] of routes.filter((_, i) => i % 2 === half)) {
      await page.goto(path)
      await expect.soft(page, path).toHaveTitle(new RegExp(title))
      const box = await nav(page).boundingBox()
      expect.soft(box.y + box.height, path).toBe(740)
      await expect.soft(page.getByRole('button', { name: /^(menu|buka menu|navigasi)/i }), path).toHaveCount(0)
      await expect.soft(page.getByTestId('active-scope'), path).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect.soft(overflow, path).toBe(0)
    }
  })
}

for (const [role, items] of Object.entries(MENU)) {
  test(`UT-31 8.3 menu for ${role}`, async ({ page }) => {
    await page.addInitScript((r) => localStorage.setItem('preview_role', r), role)
    await page.goto('/')
    const labels = items.map((i) => (i === INPUT ? 'Input' : ([i].flat()[1] ?? ROUTES[i].title)))
    await expect(nav(page).getByRole('listitem')).toHaveText(labels.map((l) => new RegExp(`^${l}`)))
    for (const item of items.filter((i) => i !== INPUT)) {
      const [path] = [item].flat()
      await nav(page).locator(`a[href="${path}"]`).click()
      await expect(page).toHaveURL(path)
      await expect(nav(page)).toBeVisible()
    }
  })
}

test('8.3 Input opens two options and closes after a choice', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Input' }).click()
  await page.getByRole('link', { name: 'Pengajuan dana' }).click()
  await expect(page).toHaveURL('/pengajuan/baru')
  await expect(page.getByRole('link', { name: 'Pengajuan dana' })).toBeHidden()
})

test('UI-2 left menu on laptop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  const box = await nav(page).boundingBox()
  expect([box.x, box.y, box.height]).toEqual([0, 0, 800])
})
