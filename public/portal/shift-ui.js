const hongKong = 'Asia/Hong_Kong';
export const dateFormat = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: hongKong, ...options });
const longDate = dateFormat({ day: 'numeric', month: 'short', year: 'numeric', weekday: 'short' });
const clock = dateFormat({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const calendar = dateFormat({ day: '2-digit', month: '2-digit', year: 'numeric' });
export function dateParts(formatter, date) {
  return Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
}

export function dayKey(date) {
  const { year, month, day } = dateParts(calendar, date);
  return `${year}-${month}-${day}`;
}

export function shiftDates(shift) {
  const start = new Date(shift.starts_at);
  const end = new Date(shift.ends_at);
  const endDay = dayKey(start) === dayKey(end) ? '' : `${longDate.format(end)}, `;
  return { day: longDate.format(start), hours: `${clock.format(start)} – ${endDay}${clock.format(end)}` };
}

export function bookingControls(ctx, shiftId, registration, openPlaces) {
  const { esc } = ctx;
  const activeStatus = registration && registration.status !== 'cancelled' && registration.status;
  const label = activeStatus
    ? (activeStatus === 'waitlisted' ? 'Leave waiting list' : 'Cancel registration')
    : (openPlaces ? 'Register for shift' : 'Join waiting list');
  return `<div class="v-booking" data-shift="${esc(shiftId)}">
    <div class="v-action-default"><button type="button" class="button ${activeStatus ? 'secondary' : 'primary'}"
      data-action="${activeStatus ? 'ask' : 'register'}">${label}</button></div>
    ${activeStatus ? `<div class="v-confirm" hidden>
      <p>${activeStatus === 'confirmed' ? 'Your place will become available to another volunteer.' : 'You will lose your place in the waiting list.'}</p>
      <div class="v-confirm-actions"><button type="button" class="button secondary" data-action="cancel">Confirm cancellation</button>
      <button type="button" class="button quiet" data-action="keep">Keep registration</button></div></div>` : ''}
    <p class="v-booking-error" role="alert"></p>
  </div>`;
}

export function bindBookingControls(ctx) {
  ctx.root.querySelectorAll('.v-booking').forEach((controls) => {
    const initial = controls.querySelector('.v-action-default');
    const confirm = controls.querySelector('.v-confirm');
    const errorText = controls.querySelector('[role="alert"]');
    controls.addEventListener('click', async (event) => {
      const button = event.target.closest('button[data-action]');
      if (!button || controls.getAttribute('aria-busy') === 'true') return;
      const action = button.dataset.action;
      errorText.textContent = '';
      if (action === 'ask' || action === 'keep') {
        initial.hidden = action === 'ask';
        confirm.hidden = !initial.hidden;
        (initial.hidden ? confirm : initial).querySelector('button').focus();
        return;
      }
      const buttons = controls.querySelectorAll('button');
      const route = location.hash;
      const restoreFocus = document.activeElement === button;
      const label = button.textContent;
      button.textContent = action === 'register' ? 'Submitting…' : 'Cancelling…';
      buttons.forEach((item) => { item.disabled = true; });
      controls.setAttribute('aria-busy', 'true');
      try {
        const path = `/api/shifts/${encodeURIComponent(controls.dataset.shift)}/registration`;
        const request = action === 'register' ? { method: 'POST', body: {} } : { method: 'DELETE' };
        const { registration } = await ctx.api(path, request);
        if (!ctx.active()) return;
        const message = {
          confirmed: 'Your shift is confirmed.',
          waitlisted: 'You have joined the waiting list.',
          cancelled: 'Your registration has been cancelled.'
        };
        ctx.notify(message[registration.status]);
        await ctx.refresh();
        if (restoreFocus && location.hash === route && document.activeElement === document.body) {
          const row = document.querySelector(`[data-shift-row="${CSS.escape(controls.dataset.shift)}"]`);
          const target = row?.querySelector('.v-action-default button, h3 a') ||
            document.querySelector('.v-schedule-filters [aria-pressed="true"], .cal-day.is-selected');
          target?.focus({ preventScroll: true });
        }
      } catch (error) {
        if (ctx.active()) errorText.textContent = error.message || 'Your request could not be completed. Please try again.';
      } finally {
        controls.removeAttribute('aria-busy');
        button.textContent = label;
        buttons.forEach((item) => { item.disabled = false; });
        if (restoreFocus && ctx.active() && document.activeElement === document.body) {
          button.focus({ preventScroll: true });
        }
      }
    });
  });
}
