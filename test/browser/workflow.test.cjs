const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const {
  password, firstOrganizer, secondOrganizer, button, text, step, go, signup, signin, publish,
  visitDetail, assertMobileWidth, launchBrowser
} = require('./helpers.cjs');

function morningShift(page) {
  return page.getByRole('listitem').filter({
    has: page.getByText(/09:00.*12:00/),
    hasText: 'Edit shift'
  }).first();
}

async function adjustMorningCapacity(page, capacity) {
  const shift = morningShift(page);
  await text(shift, 'Edit shift').click();
  await shift.getByRole('spinbutton', { name: 'Capacity', exact: true }).fill(String(capacity));
  await button(shift, 'Save shift').click();
  await button(shift, 'Save shift').waitFor({ state: 'hidden' });
}

async function assertScheduled(page, title, state) {
  await go(page, 'schedule');
  // An independent session may already have the schedule open when another
  // person's cancellation or capacity edit changes its server-side record.
  await page.reload();
  await button(page, state).click();
  await page.getByRole('button', { name: state, exact: true, pressed: true }).waitFor();
  const row = page.getByRole('article').filter({ has: page.getByRole('link', { name: title, exact: true }) });
  await text(row, state).waitFor();
}

test('real browser journey across two societies and three independent volunteers', { timeout: 150000 }, async () => {
  const browser = await launchBrowser();
  const errors = [];
  const pages = [];
  async function newPage(mobile = false) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 840 },
      isMobile: mobile, hasTouch: mobile, timezoneId: 'Asia/Hong_Kong'
    });
    const page = await context.newPage();
    pages.push(page);
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => errors.push(error.message));
    return page;
  }

  const tag = randomUUID().slice(0, 8);
  const date = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const title = `Art booth ${tag}`;
  const otherTitle = `Garden booth ${tag}`;
  const benName = `Ben ${tag}`;
  try {
    const [manager, otherManager, alice, ben, cara] = await Promise.all([
      newPage(), newPage(), newPage(), newPage(true), newPage()
    ]);
    await step('Sign in both organizers by keyboard and sign up three volunteers, including on mobile', async () => {
      await Promise.all([
        signin(manager, firstOrganizer),
        signin(otherManager, secondOrganizer),
        signup(alice, `Alice ${tag}`, `alice-${tag}@example.test`),
        signup(ben, benName, `ben-${tag}@example.test`),
        signup(cara, `Cara ${tag}`, `cara-${tag}@example.test`)
      ]);
      await assertMobileWidth(ben);
    });
    await step('Keep organizer sessions on their own dashboard even after opening the volunteer schedule directly', async () => {
      await go(manager, 'schedule');
      await manager.waitForURL(/#manage$/);
      await manager.reload();
      await manager.getByRole('heading', { name: 'Manage activities', exact: true }).waitFor();
      assert.equal(await manager.getByRole('link', { name: 'My schedule', exact: true }).count(), 0);
      await alice.getByRole('link', { name: 'My schedule', exact: true }).waitFor();
    });

    let activityId, otherId;
    await step('Create two overlapping shifts in different societies and edit capacity', async () => {
      [activityId, otherId] = await Promise.all([
        publish(manager, title, firstOrganizer.society, date, 2),
        publish(otherManager, otherTitle, secondOrganizer.society, date, 2)
      ]);
      await adjustMorningCapacity(manager, 1);
    });

    await step('Filter by society and date, open the matching activity and reserve the last place', async () => {
      await alice.getByRole('combobox', { name: 'Society', exact: true }).selectOption({ label: firstOrganizer.society });
      await alice.getByLabel('Shift date', { exact: true }).fill(date);
      await button(alice, 'Apply filters').click();
      const hit = alice.getByRole('link', { name: title, exact: true });
      await hit.waitFor();
      assert.equal(await alice.getByRole('link', { name: otherTitle, exact: true }).count(), 0);
      await hit.click();
      await button(alice, 'Register for shift').click();
      await button(alice, 'Cancel registration').waitFor();
    });

    await step('Reject a conflicting shift while preserving the original place', async () => {
      await visitDetail(alice, otherId, otherTitle);
      await button(alice, 'Register for shift').click();
      await alice.getByText(/overlaps another confirmed shift/i).waitFor();
      await assertScheduled(alice, title, 'Confirmed');
    });

    await step('Queue two volunteers in a known order, then cancel and promote only the first', async () => {
      for (const page of [ben, cara]) {
        await visitDetail(page, activityId, title);
        await button(page, 'Join waiting list').click();
        await button(page, 'Leave waiting list').waitFor();
      }
      await button(alice, 'Cancel registration').click();
      await button(alice, 'Confirm cancellation').click();
      await text(alice, 'Your registration has been cancelled.').waitFor();
      await assertScheduled(alice, title, 'Cancelled');
      await assertScheduled(ben, title, 'Confirmed');
      await assertMobileWidth(ben);
      await assertScheduled(cara, title, 'Waitlisted');
    });

    await step('See confirmed and waiting volunteers, their contact details, and their shifts in one activity roster', async () => {
      await text(manager, 'Add shift').click();
      const add = manager.getByRole('button', { name: 'Create shift', exact: true }).locator('xpath=ancestor::form');
      await add.getByLabel('Starts (HKT)', { exact: true }).fill(`${date}T14:00`);
      await add.getByLabel('Ends (HKT)', { exact: true }).fill(`${date}T16:00`);
      await add.getByLabel('Capacity', { exact: true }).fill('1');
      await button(add, 'Create shift').click();
      await text(manager, 'Shift created.').waitFor();

      await visitDetail(alice, activityId, title);
      const afternoon = alice.getByRole('article').filter({ hasText: /14:00.*16:00/ });
      await button(afternoon, 'Register for shift').click();
      await button(afternoon, 'Cancel registration').waitFor();
      await manager.getByRole('main').getByRole('link', { name: 'Manage activities', exact: true }).click();
      const listedActivity = manager.getByRole('listitem').filter({
        has: manager.getByRole('link', { name: title, exact: true })
      });
      await listedActivity.getByRole('link', { name: 'View registrations', exact: true }).click();
      await manager.getByRole('heading', { name: 'Registrations', exact: true }).waitFor();
      const table = manager.getByRole('table', { name: 'Activity registrations', exact: true });

      const cases = [
        ['alice', 'Alice', 'Cancelled', /09:00.*12:00/],
        ['alice', 'Alice', 'Confirmed', /14:00.*16:00/],
        ['ben', 'Ben', 'Confirmed', /09:00.*12:00/],
        ['cara', 'Cara', 'Waitlisted', /09:00.*12:00/]
      ];
      for (const [emailName, name, state, times] of cases) {
        const email = `${emailName}-${tag}@example.test`;
        const row = table.getByRole('row').filter({ hasText: email }).filter({ hasText: times });
        await text(row, `${name} ${tag}`).waitFor();
        await text(row, email).waitFor();
        await text(row, state).waitFor();
      }
      await manager.getByRole('combobox', { name: 'Registration status', exact: true }).selectOption('waitlisted');
      const waitingRow = table.getByRole('row').filter({ hasText: `cara-${tag}@example.test` });
      await text(waitingRow, 'Waitlist position 1').waitFor();
      assert.equal(await table.getByRole('row').count(), 2, 'Header plus the single waiting volunteer');
      await manager.getByRole('combobox', { name: 'Registration status', exact: true }).selectOption('');
      await manager.getByRole('searchbox', { name: 'Find a volunteer', exact: true }).fill(`ben-${tag}@example.test`);
      await text(table, `ben-${tag}@example.test`).waitFor();
      assert.equal(await table.getByRole('row').count(), 2, 'Header plus the matching email');

      await go(manager, `manage/activity/${activityId}`);
      await manager.getByRole('heading', { name: title, exact: true }).waitFor();
    });

    await step('Mark attendance, then use a capacity increase to promote the remaining volunteer', async () => {
      await text(morningShift(manager), 'View roster').click();
      const attendance = manager.getByRole('combobox', { name: `Attendance for ${benName}`, exact: true });
      await attendance.selectOption('present');
      await attendance.locator('xpath=ancestor::form').getByRole('button', { name: 'Save attendance' }).click();
      await text(manager, 'Attendance saved.').waitFor();
      await manager.reload();
      await text(morningShift(manager), 'View roster').click();
      assert.equal(await attendance.inputValue(), 'present');
      await adjustMorningCapacity(manager, 2);
      await assertScheduled(cara, title, 'Confirmed');
    });

    await step('Refuse cross-society management and direct organizer access by a volunteer', async () => {
      await go(otherManager, `manage/activity/${activityId}`);
      await otherManager.getByRole('heading', { name: 'Organizer access required', exact: true }).waitFor();
      assert.equal(await text(otherManager, 'Edit activity').count(), 0);
      await go(otherManager, `manage/activity/${activityId}/registrations`);
      await otherManager.getByRole('heading', { name: 'Organizer access required', exact: true }).waitFor();
      assert.equal(await otherManager.getByRole('table', { name: 'Activity registrations' }).count(), 0);
      assert.equal(await text(otherManager, `ben-${tag}@example.test`).count(), 0);
      await go(alice, 'manage');
      await text(alice, 'Organizer access required').waitFor();
    });

    await step('Log out on mobile, reload a protected route and verify the sign-in form', async () => {
      await text(ben, 'Sign out').click();
      await button(ben, 'Sign in').waitFor();
      await go(ben, 'schedule');
      await ben.reload();
      await button(ben, 'Sign in').waitFor();
      await assertMobileWidth(ben);
    });
    await step('Show a failed login clearly and resume a protected page with the same volunteer account', async () => {
      await go(ben, 'schedule');
      await ben.waitForURL(/#signin$/);
      await ben.getByLabel('Email', { exact: true }).fill(`ben-${tag}@example.test`);
      await ben.getByLabel('Password', { exact: true }).fill('incorrect-test-password');
      await button(ben, 'Sign in').click();
      await ben.getByRole('alert').filter({ hasText: 'Invalid email or password.' }).waitFor();
      await ben.getByLabel('Password', { exact: true }).fill(password);
      await button(ben, 'Sign in').click();
      await ben.getByRole('heading', { name: 'My schedule', exact: true }).waitFor();
      await assertMobileWidth(ben);
    });
    await step('Cancel deletion by keyboard and show a recoverable deletion error without losing the activity', async () => {
      await go(manager, `manage/activity/${activityId}`);
      const opener = button(manager, 'Delete activity');
      await opener.click();
      const dialog = manager.getByRole('dialog', { name: 'Delete activity?', exact: true });
      await dialog.waitFor();
      assert.match(await dialog.textContent(), new RegExp(title));
      assert.match(await dialog.textContent(), /shifts, registrations and attendance records/);
      assert.equal(await button(dialog, 'Cancel').evaluate(node => node === document.activeElement), true);
      await manager.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await opener.evaluate(node => node === document.activeElement), true);
      const endpoint = `**/api/activities/${activityId}`;
      await manager.route(endpoint, route => route.request().method() === 'DELETE'
        ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Please try again.' }) })
        : route.continue());
      await opener.click();
      await button(dialog, 'Delete activity').click();
      await dialog.getByRole('alert').filter({ hasText: 'Please try again.' }).waitFor();
      assert.equal(await button(dialog, 'Delete activity').isEnabled(), true);
      await button(dialog, 'Cancel').click();
      await dialog.waitFor({ state: 'hidden' });
      await manager.unroute(endpoint);
      await manager.getByRole('heading', { name: title, exact: true }).waitFor();
    });
    await step('Delete a populated activity from the mobile dashboard and remove it from volunteer schedules', async () => {
      await manager.setViewportSize({ width: 390, height: 844 });
      await go(manager, 'manage');
      const row = manager.getByRole('listitem').filter({ has: manager.getByRole('link', { name: title, exact: true }) });
      await button(row, 'Delete activity').click();
      const dialog = manager.getByRole('dialog', { name: 'Delete activity?', exact: true });
      await dialog.waitFor();
      await assertMobileWidth(manager);
      const bounds = await dialog.boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390, 'Confirmation fits the mobile viewport');
      await button(dialog, 'Delete activity').click();
      await text(manager, 'Activity deleted.').waitFor();
      await row.waitFor({ state: 'hidden' });
      await manager.getByRole('heading', { name: 'Manage activities', exact: true }).waitFor();
      for (const volunteer of [alice, ben, cara]) {
        await go(volunteer, 'schedule');
        await volunteer.reload();
        await volunteer.getByRole('heading', { name: 'No registrations yet', exact: true }).waitFor();
        assert.equal(await volunteer.getByRole('link', { name: title, exact: true }).count(), 0);
      }
      await go(otherManager, `manage/activity/${otherId}`);
      await otherManager.getByRole('heading', { name: otherTitle, exact: true }).waitFor();
      await button(otherManager, 'Delete activity').click();
      await button(otherManager.getByRole('dialog'), 'Delete activity').click();
      await text(otherManager, 'Activity deleted.').waitFor();
      await otherManager.getByRole('heading', { name: 'Manage activities', exact: true }).waitFor();
      assert.equal(await otherManager.getByRole('link', { name: otherTitle, exact: true }).count(), 0);
    });
    assert.deepEqual(errors, [], 'Page JavaScript errors');
  } catch (failure) {
    for (const page of pages) {
      if (!page.isClosed()) {
        const screen = await page.getByRole('main').ariaSnapshot({ timeout: 1500 }).catch(() => '');
        console.error(`${page.url()}\n${screen.slice(0, 3000)}`);
      }
    }
    throw failure;
  } finally {
    await browser.close();
  }
});
