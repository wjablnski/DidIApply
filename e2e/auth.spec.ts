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
