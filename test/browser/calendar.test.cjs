const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const {
  firstOrganizer, button, text, go, signup, signin, publish, visitDetail, assertMobileWidth, launchBrowser
} = require('./helpers.cjs');

const hour = 3_600_000;
function hongKongDates() {
  const today = new Date(Date.now() + 8 * hour);
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 2, 1));
  const previous = new Date(first.getTime() - 24 * hour);
  const key = day => day.toISOString().slice(0, 10);
  return { today: key(today), first: key(first), previous: key(previous) };
}

function entry(page, title) {
  return page.locator('[data-shift-row]').filter({ has: page.getByRole('link', { name: title, exact: true }) });
}

async function selectDate(page, day) {
  const date = page.locator(`button[data-date="${day}"]`);
  await date.tap();
  await page.waitForURL(url => new URLSearchParams(url.hash.split('?')[1]).get('date') === day);
}

test('volunteer calendar shows Hong Kong dates, eligible vacancies and actual booking states', { timeout: 150000 }, async () => {
  const browser = await launchBrowser();
  try {
    const manager = await browser.newPage();
    const otherVolunteer = await browser.newPage();
    const volunteer = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      timezoneId: 'America/Los_Angeles'
    });
    const societyRequests = new Set();
    for (const page of [manager, otherVolunteer, volunteer]) {
      page.setDefaultTimeout(8000);
      page.on('request', request => {
        if (new URL(request.url()).pathname === '/api/societies') {
          societyRequests.add(new URL(page.url()).hash.split('?')[0]);
        }
      });
    }
    const tag = randomUUID().slice(0, 8);
    await Promise.all([
      signin(manager, firstOrganizer),
      signup(otherVolunteer, `Sam ${tag}`, `calendar-sam-${tag}@example.test`),
      signup(volunteer, `Lee ${tag}`, `calendar-lee-${tag}@example.test`)
    ]);
    for (const route of ['#discover', '#manage']) {
      assert.ok(societyRequests.has(route), `The society list was requested on ${route}`);
    }
    const { today, first, previous } = hongKongDates();
    const titles = {
      morning: `Early shift ${tag}`,
      overnight: `Night shift ${tag}`,
      full: `Full shift ${tag}`,
      midnight: `Previous day only ${tag}`
    };
    async function createShift(title, start, end) {
      await go(manager, 'manage');
      return publish(manager, title, firstOrganizer.society, first, 1, { start, end });
    }
    await createShift(titles.morning, `${first}T00:15`, `${first}T01:15`);
    assert.ok(societyRequests.has('#manage/new'), 'The publish form requested the society list');
    await createShift(titles.overnight, `${previous}T23:30`, `${first}T00:45`);
    const fullId = await createShift(titles.full, `${first}T10:00`, `${first}T11:00`);
    await createShift(titles.midnight, `${previous}T22:00`, `${first}T00:00`);
    await visitDetail(otherVolunteer, fullId, titles.full);
    await button(otherVolunteer, 'Register for shift').click();
    await button(otherVolunteer, 'Cancel registration').waitFor();

    assert.equal(await manager.getByRole('link', { name: 'Calendar', exact: true }).count(), 0);
    await go(manager, `calendar?date=${first}`);
    await manager.waitForURL(/#manage$/);
    await manager.getByRole('heading', { name: 'Manage activities', exact: true }).waitFor();

    await volunteer.getByRole('link', { name: 'Calendar', exact: true }).click();
    await volunteer.getByRole('heading', { name: 'Shift calendar', exact: true }).waitFor();
    await assertMobileWidth(volunteer);
    await button(volunteer, 'Next month').click();
    await selectDate(volunteer, previous);
    const agendaTitle = volunteer.locator('#cal-agenda-date:focus');
    await agendaTitle.waitFor();
    const bounds = await agendaTitle.boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y < volunteer.viewportSize().height, 'Mobile tap reveals the focused agenda');
    await button(volunteer, 'Back to month').tap();
    await volunteer.locator(`button[data-date="${previous}"][aria-pressed="true"]:focus`).waitFor();
    await text(entry(volunteer, titles.midnight), 'Open').waitFor();
    await text(entry(volunteer, titles.overnight), 'Open').waitFor();
    assert.equal(await entry(volunteer, titles.morning).count(), 0, 'HKT early shift appears on the first day of next month');

    await button(volunteer, 'Next month').click();
    await selectDate(volunteer, first);
    const morning = entry(volunteer, titles.morning);
    const night = entry(volunteer, titles.overnight);
    const full = entry(volunteer, titles.full);
    const group = name => volunteer.locator('section').filter({
      has: volunteer.getByRole('heading', { level: 3, name, exact: true })
    }).filter({ hasNot: volunteer.getByRole('heading', { level: 2 }) });
    const available = group('Available to join');
    const mine = group('My registrations');
    await available.getByRole('link', { name: titles.morning, exact: true }).waitFor();
    await available.getByRole('link', { name: titles.full, exact: true }).waitFor();
    await text(morning, 'Open').waitFor();
    assert.match(await morning.innerText(), /00:15.*01:15/, 'Agenda times are displayed in HKT');
    await text(night, 'Open').waitFor();
    await text(full, 'Waitlist only').waitFor();
    assert.equal(await entry(volunteer, titles.midnight).count(), 0, 'A shift ending at midnight belongs only to the preceding day');
    await button(morning, 'Register for shift').click();
    await text(morning, 'Confirmed').waitFor();
    await night.waitFor({ state: 'detached' });
    await button(full, 'Join waiting list').click();
    await text(full, 'Waitlisted').waitFor();
    await mine.getByRole('link', { name: titles.morning, exact: true }).waitFor();
    await mine.getByRole('link', { name: titles.full, exact: true }).waitFor();
    await assertMobileWidth(volunteer);

    await button(morning, 'Cancel registration').click();
    await button(morning, 'Confirm cancellation').click();
    await text(morning, 'Open').waitFor();
    await text(night, 'Open').waitFor();
    await button(morning, 'Register for shift').click();
    await text(morning, 'Confirmed').waitFor();
    await button(otherVolunteer, 'Cancel registration').click();
    await button(otherVolunteer, 'Confirm cancellation').click();
    await text(otherVolunteer, 'Your registration has been cancelled.').waitFor();
    await otherVolunteer.getByRole('link', { name: 'My schedule', exact: true }).click();
    await text(entry(otherVolunteer, titles.full), 'Cancelled').waitFor();
    await volunteer.reload();
    await text(full, 'Confirmed').waitFor();
    const firstDay = volunteer.locator(`button[data-date="${first}"]`);
    await firstDay.press('ArrowRight');
    await volunteer.locator(`button[data-date="${first.slice(0, 8)}02"][aria-pressed="true"]`).waitFor();
    await volunteer.keyboard.press('ArrowLeft');
    await volunteer.locator(`button[data-date="${first}"][aria-pressed="true"]`).waitFor();

    await button(volunteer, 'Previous month').click();
    await selectDate(volunteer, previous);
    await text(entry(volunteer, titles.midnight), 'Open').waitFor();
    await button(volunteer, 'Today').click();
    await volunteer.waitForURL(url => url.hash === '#calendar' || new URLSearchParams(url.hash.split('?')[1]).get('date') === today);
    await volunteer.locator(`button[data-date="${today}"]`).waitFor();
    const redundantRequests = [...societyRequests].filter(route =>
      route.startsWith('#activity/') || route === '#schedule' || route === '#calendar'
    );
    assert.deepEqual(redundantRequests, [], 'Detail, schedule and calendar stay independent of the society list');
  } finally {
    await browser.close();
  }
});
