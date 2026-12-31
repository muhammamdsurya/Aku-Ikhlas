import { expect, test } from '@playwright/test'
import { INPUT, MENU, ROUTES } from '../../src/lib/menu.js'
import { createUser, loadUnits } from '../db/helpers.js'
import { openAs } from './auth.js'

const nav = (page) => page.getByRole('navigation', { name: 'Menu utama' })

// One browser session per part keeps the run short. Soft checks still report every failing route.
const routes = Object.entries(ROUTES)
for (const part of [0, 1, 2]) {
  test(`UT-31 UT-30 UI-2 bottom menu on every route at 360 px, part ${part + 1}`, async ({ page }) => {
    const id = await loadUnits()
    const user = await createUser('menu-semua', [
      { peran: 'admin' }, { peran: 'ketua' }, { peran: 'bendahara' }, { peran: 'staf', id_divisi: id.SAR },
    ])
    await openAs(page, user)
    await expect(nav(page)).toBeVisible()
    for (const [path, { title }] of routes.filter((_, i) => i % 3 === part)) {
      await page.goto(path)
      await expect.soft(page, path).toHaveTitle(new RegExp(title))
      await expect(nav(page)).toBeVisible()
      await expect.soft(page.getByRole('status', { name: 'Memuat' }), path).toHaveCount(0)
      const box = await nav(page).boundingBox()
      expect.soft(box.y + box.height, path).toBe(740)
      await expect.soft(page.getByRole('button', { name: /^(menu\b|buka menu|navigasi)/i }), path).toHaveCount(0)
      await expect.soft(page.getByTestId('active-scope'), path).toBeVisible()
      // Pages that need ?id= say so without it (AK-2)
      const needsId = /detail|lpj|rekonsiliasi/.test(path)
      if (!needsId) await expect.soft(page.getByText('Data tidak ditemukan'), path).toHaveCount(0)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect.soft(overflow, path).toBe(0)
    }
  })
}

for (const [role, items] of Object.entries(MENU).filter(([r]) => r !== 'panitia')) {
  test(`UT-31 8.3 menu for ${role}`, async ({ page }) => {
    const id = await loadUnits()
    const scoped = role === 'staf' || role === 'kepala'
    await openAs(page, await createUser(`menu-${role}`, [{ peran: role, id_divisi: scoped ? id.PDK : null }]))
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

test('8.3 Input opens two options and closes after a choice, UI-2 left menu on laptop', async ({ page }) => {
  const id = await loadUnits()
  await openAs(page, await createUser('menu-input', [{ peran: 'staf', id_divisi: id.DKM }]))
  await page.getByRole('button', { name: 'Input' }).click()
  await page.getByRole('link', { name: 'Pengajuan dana' }).click()
  await expect(page).toHaveURL('/pengajuan/baru')
  await expect(page.getByRole('link', { name: 'Pengajuan dana' })).toBeHidden()

  await page.setViewportSize({ width: 1280, height: 800 })
  const box = await nav(page).boundingBox()
  expect([box.x, box.y, box.height]).toEqual([0, 0, 800])

  // Icons only, names stay for screen readers, and the choice is kept
  await nav(page).getByRole('button', { name: 'Perkecil menu' }).click()
  await page.reload()
  await expect(nav(page).getByRole('button', { name: 'Perbesar menu' })).toBeVisible()
  expect((await nav(page).boundingBox()).width).toBe(88)
  expect((await nav(page).getByRole('link', { name: 'Uang masuk' }).locator('span').last().boundingBox()).width).toBeLessThanOrEqual(1)
  await nav(page).getByRole('link', { name: 'Uang masuk' }).click()
  await expect(page).toHaveURL('/penerimaan')
  await nav(page).getByRole('button', { name: 'Perbesar menu' }).click()
  expect((await nav(page).boundingBox()).width).toBe(248)
})
