# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: smoke.spec.ts >> renders telecom support portal and navigates to sign in, forgot password, and sign up
- Location: e2e/smoke.spec.ts:3:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Welcome back')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Welcome back') with timeout 5000ms
  - waiting for getByText('Welcome back')

```

```yaml
- strong: Something went wrong!
- button "Hide Error"
- code: Network Error
```

# Test source

```ts
  1  | import { expect, test } from '@playwright/test';
  2  | 
  3  | test('renders telecom support portal and navigates to sign in, forgot password, and sign up', async ({
  4  |   page,
  5  | }) => {
  6  |   await page.goto('/');
  7  |   await expect(page.getByText('Instant support for your mobile services')).toBeVisible();
  8  | 
  9  |   await page
  10 |     .getByRole('link', { name: /sign in/i })
  11 |     .first()
  12 |     .click();
> 13 |   await expect(page.getByText('Welcome back')).toBeVisible();
     |                                                ^ Error: expect(locator).toBeVisible() failed
  14 | 
  15 |   await page.getByRole('link', { name: 'Forgot password?' }).click();
  16 |   await expect(page.getByText('Reset your password')).toBeVisible();
  17 | 
  18 |   await page.getByRole('link', { name: /back to sign in/i }).click();
  19 |   await page.getByRole('link', { name: 'Create an account' }).click();
  20 |   await expect(page.getByText('Create your account')).toBeVisible();
  21 | });
  22 | 
```