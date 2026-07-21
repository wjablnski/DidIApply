import { expect, test } from '@playwright/test';

test.describe('auth', () => {
  test('login page renders the sign-in form in Polish by default', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByText('Witaj w DidIApply')).toBeVisible();
    await expect(page.getByLabel('E-mail')).toBeVisible();
    await expect(page.getByLabel('Hasło')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zaloguj się' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Załóż konto' })).toBeVisible();
  });

  test('the brand mark links back to the landing page', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: 'DidIApply' }).click();
    await expect(page).toHaveURL('/');
  });

  test('validation is custom and localized, not the browser bubble', async ({ page }) => {
    // Native constraint validation is worded and localized by the *browser*, so
    // a Polish UI would pop an English "Please fill out this field". Submitting
    // an invalid form must reach our Server Action and render Polish messages.
    await page.goto('/login');
    await page.getByLabel('E-mail').fill('nope');
    await page.getByLabel('Hasło').fill('123');
    await page.getByRole('button', { name: 'Zaloguj się' }).click();

    await expect(page.getByText('Podaj prawidłowy adres e-mail.')).toBeVisible();
    await expect(page.getByText('Hasło musi mieć co najmniej 6 znaków.')).toBeVisible();
    await expect(page.getByLabel('E-mail')).toHaveAttribute('aria-invalid', 'true');
  });

  test('unauthenticated visit to the app redirects to login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('language switcher toggles the UI from Polish to English', async ({ page }) => {
    await page.goto('/login');

    // Default is Polish; open the language menu (aria-label) and pick English.
    await page.getByRole('button', { name: 'Zmień język' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();

    await expect(page.getByText('Welcome to DidIApply')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByLabel('Email')).toBeVisible();
  });
});
