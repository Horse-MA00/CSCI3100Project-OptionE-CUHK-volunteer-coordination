const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { randomBytes } = require('node:crypto');

function launchBrowser() {
  const channel = process.env.PLAYWRIGHT_CHANNEL || 'chrome';
  return chromium.launch(channel === 'chromium' ? { headless: true } : { headless: true, channel });
}

// The separate Compose project on this loopback port owns disposable QA data.
const base = 'http://127.0.0.1:3101/';
const password = randomBytes(24).toString('hex');
const [firstOrganizer, secondOrganizer] = JSON.parse(process.env.BROWSER_TEST_ORGANIZERS);

function button(page, name) {
  return page.getByRole('button', { name, exact: true });
}

function text(page, name) {
  return page.getByText(name, { exact: true });
}

async function step(name, action) {
  try {
    await action();
    console.log(`  ✓ ${name}`);
  } catch (cause) {
    throw new Error(name, { cause });
  }
}

async function go(page, route) {
  await page.goto(`${base}#${route}`);
}

async function signup(page, name, email) {
  await page.goto(base);
  await page.getByRole('link', { name: 'Create account', exact: true }).click();
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await button(page, 'Create account').click();
  await page.getByRole('heading', { name: 'Discover activities', exact: true }).waitFor();
  await page.getByRole('link', { name: 'My schedule', exact: true }).waitFor();
}

async function signin(page, organizer) {
  await page.goto(base);
  await page.getByLabel('Email', { exact: true }).fill(organizer.email);
  assert.equal(await page.getByRole('main').locator('img').count(), 0, 'Sign-in form is photo-free');
  const field = page.getByLabel('Password', { exact: true });
  await field.fill(organizer.password);
  await field.press('Enter');
  await page.getByRole('heading', { name: 'Manage activities', exact: true }).waitFor();
  assert.equal(new URL(page.url()).hash, '#manage');
  assert.equal(await page.getByRole('link', { name: 'My schedule', exact: true }).count(), 0);
}

async function publish(page, title, society, date, capacity, times = {}) {
  await page.getByRole('main').getByRole('link', { name: 'Publish activity', exact: true }).click();
  await page.getByRole('combobox', { name: 'Society', exact: true }).selectOption({ label: society });
  await page.getByLabel('Activity title').fill(`${title} draft`);
  await page.getByLabel('Description').fill('Fictional browser acceptance exercise.');
  await page.getByLabel('Starts (HKT)', { exact: true }).fill(times.start || `${date}T09:00`);
  await page.getByLabel('Ends (HKT)', { exact: true }).fill(times.end || `${date}T12:00`);
  await page.getByLabel('Capacity', { exact: true }).fill(String(capacity));
  await button(page, 'Publish activity').click();
  await page.waitForURL(/#manage\/activity\/\d+/);
  const id = page.url().match(/#manage\/activity\/(\d+)/)[1];
  await text(page, 'Edit activity').click();
  await page.getByLabel('Activity title', { exact: true }).fill(title);
  await button(page, 'Save activity').click();
  await page.getByRole('heading', { name: title, exact: true }).waitFor();
  await text(page, 'Edit shift').waitFor();
  return id;
}

async function visitDetail(page, id, title) {
  await go(page, `activity/${id}`);
  await page.getByRole('heading', { name: title, exact: true }).waitFor();
}

async function assertMobileWidth(page) {
  const dimensions = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth
  }));
  assert.equal(dimensions.viewport, 390, 'Mobile viewport');
  assert.ok(dimensions.content <= dimensions.viewport + 1, 'Page should fit without horizontal scrolling');
}

module.exports = {
  password, firstOrganizer, secondOrganizer, button, text, step, go, signup, signin,
  publish, visitDetail, assertMobileWidth, launchBrowser
};
