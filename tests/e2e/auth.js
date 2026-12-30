/** Puts a real session in the browser, skipping the sign-in form. */
export async function openAs(page, user, path = '/') {
  await page.addInitScript(() => delete Navigator.prototype.canShare) // the native share sheet cannot be tested
  await page.goto('/masuk')
  await page.evaluate(([key, session]) => localStorage.setItem(key, session), [user.db.auth.storageKey, JSON.stringify(user.session)])
  await page.goto(path)
}

export async function fillLogin(page, { email, password }) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Kata sandi', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
}
