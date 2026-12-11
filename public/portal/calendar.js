import { bindBookingControls, bookingControls, dayKey, shiftDates } from './shift-ui.js';
import { backIcon } from './navigation-ui.js';

// Calendar navigation uses civil dates. UTC arithmetic keeps the browser's own zone out of the grid.
const utcFormat = options => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
const monthFormat = utcFormat({ month: 'long', year: 'numeric' });
const fullDate = utcFormat({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const stateLabels = { confirmed: 'Confirmed', waitlisted: 'Waitlisted', open: 'Open', waitlist_only: 'Waitlist only' };
const isMine = shift => shift.calendar_status === 'confirmed' || shift.calendar_status === 'waitlisted';

function civilDate(key) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(key || '')) return null;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10) === key ? date : null;
}

function calendarKey(date) {
  return date.getUTCFullYear() >= 1000 && date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : null;
}

function offsetDay(date, days) {
  return calendarKey(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days)));
}

function offsetMonth(date, delta) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + delta;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return calendarKey(new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay))));
}

function daysOfMonth(date, shifts) {
  const month = calendarKey(date).slice(0, 7);
  const length = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  const days = new Map();
  for (let day = 1; day <= length; day++) {
    days.set(month + '-' + String(day).padStart(2, '0'), []);
  }
  for (const shift of shifts) {
    const start = dayKey(new Date(shift.starts_at));
    // An end exactly at midnight belongs to the preceding day.
    const end = dayKey(new Date(Date.parse(shift.ends_at) - 1));
    for (const [key, items] of days) {
      if (key >= start && key <= end) items.push(shift);
    }
  }
  return days;
}

function dayCount(amount, label, kind) {
  return amount ? `<span class="cal-count ${kind}"><span class="cal-mark"></span><span class="cal-count-value">${amount}</span>
    <span class="cal-count-label">${label}</span></span>` : '';
}

function monthGrid(ctx, days, selected, today) {
  const first = civilDate(days.keys().next().value);
  const cells = Array((first.getUTCDay() + 6) % 7).fill('');
  for (const [key, shifts] of days) {
    const date = civilDate(key);
    const mine = shifts.filter(isMine).length;
    const available = shifts.length - mine;
    const label = `${fullDate.format(date)}, ${mine} registered, ${available} available to join`;
    cells.push(`<td><button type="button" data-date="${key}" data-calendar-focus="day"
      class="cal-day${key === selected ? ' is-selected' : ''}${key === today ? ' is-today' : ''}"
      aria-label="${label}" aria-pressed="${key === selected}" tabindex="${key === selected ? '0' : '-1'}"
      ${key === today ? 'aria-current="date"' : ''}>
      <span class="cal-number">${date.getUTCDate()}</span><span class="cal-counts" aria-hidden="true">${dayCount(mine, 'mine', 'is-mine')}${dayCount(available, 'to join', 'is-open')}</span>
      ${shifts.length ? `<span class="cal-preview">${ctx.esc(shifts[0].activity.title)}</span>` : ''}</button></td>`);
  }
  while (cells.length % 7) cells.push('');
  let rows = '';
  for (let i = 0; i < cells.length; i += 7) {
    rows += '<tr>' + cells.slice(i, i + 7).map(cell => cell || '<td class="cal-blank"></td>').join('') + '</tr>';
  }
  return `<thead><tr>${weekdays.map(day => `<th scope="col">${day}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>`;
}

function agendaEvent(ctx, shift, key) {
  const { esc } = ctx;
  const state = shift.calendar_status;
  const url = new URLSearchParams({ from: 'calendar', date: key });
  const { day, hours } = shiftDates(shift);
  const timeLabel = dayKey(new Date(shift.starts_at)) === key ? hours : day + ', ' + hours;
  const registration = isMine(shift) ? { status: state } : null;
  const future = Date.parse(shift.starts_at) > Date.now();
  return `<li class="cal-event" data-shift-row="${esc(shift.id)}">
    <div class="cal-event-info"><span class="cal-state" data-status="${esc(state)}">${stateLabels[state]}</span>
      <h4><a href="#activity/${encodeURIComponent(shift.activity.id)}?${esc(url)}">${esc(shift.activity.title)}</a></h4>
      <p class="cal-society">${esc(shift.society.name)}</p>
      <p class="cal-time">${esc(timeLabel)} HKT</p>
      ${state === 'open' ? `<p class="cal-places">${esc(shift.available_places)} ${shift.available_places === 1 ? 'place' : 'places'} available</p>` : ''}</div>
    ${future ? bookingControls(ctx, shift.id, registration, shift.available_places) : ''}</li>`;
}

function agendaGroup(ctx, title, items, key, empty) {
  return `<section class="cal-group"><h3>${title}</h3>
    ${items.length ? `<ul class="cal-list">${items.map(shift => agendaEvent(ctx, shift, key)).join('')}</ul>` :
      `<p class="cal-empty">${empty}</p>`}</section>`;
}

const chevron = direction => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${direction === 'prev' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'}"/></svg>`;

export async function renderCalendar(ctx) {
  const today = dayKey(new Date());
  let selected = ctx.query.get('date');
  if (!civilDate(selected)) selected = today;
  const month = selected.slice(0, 7);
  const { shifts } = await ctx.api('/api/me/calendar?month=' + month);
  if (!ctx.active()) return;
  const date = civilDate(selected);
  const days = daysOfMonth(date, shifts);
  ctx.root.innerHTML = `<div class="v-page v-calendar">
    <header class="cal-heading"><h1 class="page-heading">Shift calendar</h1><span class="cal-zone">Hong Kong time (HKT)</span></header>
    <div class="cal-layout"><section class="cal-month panel" aria-labelledby="cal-month-name">
      <div class="cal-toolbar"><h2 id="cal-month-name">${monthFormat.format(date)}</h2>
        <div class="cal-month-actions">
          <button class="button secondary" type="button" data-calendar-focus="prev" aria-label="Previous month" ${offsetMonth(date, -1) ? '' : 'disabled'}>${chevron('prev')}</button>
          <button class="button secondary" type="button" data-calendar-focus="today">Today</button>
          <button class="button secondary" type="button" data-calendar-focus="next" aria-label="Next month" ${offsetMonth(date, 1) ? '' : 'disabled'}>${chevron('next')}</button>
        </div></div>
      <table class="cal-grid" aria-labelledby="cal-month-name">${monthGrid(ctx, days, selected, today)}</table>
      <div class="cal-legend"><span class="cal-legend-item is-mine"><span class="cal-mark"></span>My registrations</span>
        <span class="cal-legend-item is-open"><span class="cal-mark"></span>Available to join</span></div></section>
      <section class="cal-agenda panel" aria-labelledby="cal-agenda-date"><h2 id="cal-agenda-date" aria-live="polite" tabindex="-1"></h2><div data-agenda></div>
        <button class="button back-control cal-back-to-month" type="button" aria-label="Back to month" title="Back to month">${backIcon}</button></section>
    </div></div>`;
  const grid = ctx.root.querySelector('.cal-grid');
  function drawAgenda() {
    const items = days.get(selected);
    ctx.root.querySelector('#cal-agenda-date').textContent = fullDate.format(civilDate(selected));
    ctx.root.querySelector('[data-agenda]').innerHTML =
      agendaGroup(ctx, 'My registrations', items.filter(isMine), selected, 'You have no registrations for this day.') +
      agendaGroup(ctx, 'Available to join', items.filter(shift => !isMine(shift)), selected, 'No upcoming shifts available to join on this day.');
    bindBookingControls(ctx);
  }
  drawAgenda();

  function selectDay(key, focusDay) {
    if (!ctx.active() || !key) return;
    if (!days.has(key)) return ctx.go('calendar?date=' + key);
    const previous = grid.querySelector('.is-selected');
    previous.classList.remove('is-selected');
    previous.setAttribute('aria-pressed', 'false');
    previous.tabIndex = -1;
    selected = key;
    const target = grid.querySelector(`[data-date="${key}"]`);
    target.classList.add('is-selected');
    target.setAttribute('aria-pressed', 'true');
    target.tabIndex = 0;
    if (focusDay) target.focus();
    ctx.replaceCurrentRoute('calendar?date=' + key);
    drawAgenda();
  }

  grid.addEventListener('click', event => {
    const button = event.target.closest('[data-date]');
    if (!button || !ctx.active()) return;
    selectDay(button.dataset.date, true);
    if (event.detail && window.matchMedia('(max-width: 54rem)').matches) {
      const heading = ctx.root.querySelector('#cal-agenda-date');
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    }
  });
  ctx.root.querySelector('.cal-back-to-month').onclick = () => grid.querySelector('.is-selected').focus();
  grid.addEventListener('keydown', event => {
    if (!event.target.matches('[data-date]') || event.altKey || event.metaKey || event.ctrlKey) return;
    const date = civilDate(selected);
    const weekday = (date.getUTCDay() + 6) % 7;
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    selectDay(offsetDay(date, offsets[event.key]), true);
  });
  ctx.root.querySelector('.cal-month-actions').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.calendarFocus;
    const key = action === 'today' ? dayKey(new Date()) : offsetMonth(civilDate(selected), action === 'prev' ? -1 : 1);
    selectDay(key, false);
  });
}
