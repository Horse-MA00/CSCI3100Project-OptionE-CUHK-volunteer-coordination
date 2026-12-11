import { bookingControls, bindBookingControls, dateFormat, dateParts, dayKey, shiftDates } from './shift-ui.js';
import { renderCalendar } from './calendar.js';
import { backIcon } from './navigation-ui.js';

const cardCalendar = dateFormat({ day: '2-digit', month: 'short', year: 'numeric', weekday: 'long' });
const statuses = { confirmed: 'Confirmed', waitlisted: 'Waitlisted', cancelled: 'Cancelled' };

function countText(count, noun, plural = noun + 's') {
  return `${count} ${count === 1 ? noun : plural}`;
}

function discoveryQuery(query) {
  const filters = new URLSearchParams();
  for (const key of ['society_id', 'date']) {
    const value = query.get(key);
    if (value) filters.set(key, value);
  }
  return filters;
}

function routeWithQuery(route, params) {
  const query = params.toString();
  return query ? `${route}?${query}` : route;
}

function cardShift(shifts, date) {
  if (date) {
    return shifts.find((shift) => dayKey(new Date(shift.starts_at)) <= date &&
      dayKey(new Date(Date.parse(shift.ends_at) - 1)) >= date) || shifts[0];
  }
  return shifts.find((shift) => Date.parse(shift.ends_at) >= Date.now()) || shifts.at(-1);
}

function cardDateLabel(shift, filtered) {
  if (filtered) return 'Shift starts';
  const now = Date.now();
  if (Date.parse(shift.starts_at) > now) return 'Next shift';
  return Date.parse(shift.ends_at) > now ? 'Current shift' : 'Last shift';
}

function activityCard(ctx, activity, filters) {
  const { esc } = ctx;
  const shift = cardShift(activity.shifts, filters.get('date'));
  let stamp = '<div class="v-card-date v-no-date">Shifts to be announced</div>';
  if (shift) {
    const { day, month, weekday, year } = dateParts(cardCalendar, new Date(shift.starts_at));
    stamp = `<div class="v-card-date"><time class="v-calendar-tab" datetime="${esc(shift.starts_at)}">
      <span class="v-date-month">${month} ${year}</span><span class="v-date-number">${day}</span>
      <span class="v-date-weekday">${weekday}</span></time>
      <span class="v-stamp-label">${cardDateLabel(shift, filters.has('date'))}</span></div>`;
  }
  const places = activity.shifts.reduce((sum, item) => sum + item.available_places, 0);
  const url = routeWithQuery(`activity/${encodeURIComponent(activity.id)}`, filters);
  return `<article class="v-activity-card">
    ${stamp}
    <div class="v-card-body">
      <p class="v-society">${esc(activity.society.name)}</p>
      <h3><a class="v-card-link" href="#${esc(url)}">${esc(activity.title)}</a></h3>
      ${activity.description ? `<p class="v-card-description">${esc(activity.description)}</p>` : ''}
    </div>
    <div class="v-card-footer"><span>${esc(countText(activity.shifts.length, 'shift'))}</span>
      ${activity.shifts.length ? `<strong>${places ? `${esc(countText(places, 'place'))} available` : 'Waiting list only'}</strong>` : ''}
      <span class="v-card-action" aria-hidden="true">View shifts →</span></div>
  </article>`;
}

async function discover(ctx) {
  const { root, esc } = ctx;
  const filters = discoveryQuery(ctx.query);
  const { activities } = await ctx.api(routeWithQuery('/api/activities', filters));
  const options = ctx.societies.map((society) => `<option value="${esc(society.id)}"
    ${String(society.id) === filters.get('society_id') ? 'selected' : ''}>${esc(society.name)}</option>`).join('');
  root.innerHTML = `<div class="v-page v-discover">
    <header class="v-hero"><h1 class="page-heading">Discover activities</h1>
      <p>Find a volunteer shift with a CUHK student society.</p></header>
    <div class="v-discover-layout">
    <form class="v-filters" aria-label="Filter activities">
      <h2>Filters</h2>
      <label class="field"><span>Society</span><select name="society_id"><option value="">All societies</option>${options}</select></label>
      <label class="field"><span>Shift date</span><input type="date" name="date"
        aria-describedby="v-date-zone" value="${esc(filters.get('date') || '')}"></label>
      <button type="submit" class="button primary">Apply filters</button>
      ${filters.size ? '<a class="v-clear" href="#discover">Clear filters</a>' : ''}
    </form>
    <section aria-labelledby="v-discover-results">
      <div class="v-section-head"><div><h2 id="v-discover-results">${filters.size ? 'Matching activities' : 'Recently posted'}</h2>
        <span class="v-results-count">${esc(countText(activities.length, 'activity', 'activities'))}</span></div>
        <small id="v-date-zone">Hong Kong time (HKT)</small></div>
      ${activities.length
        ? `<div class="v-activity-grid">${activities.map((activity) => activityCard(ctx, activity, filters)).join('')}</div>`
        : `<div class="empty-state"><h3>${filters.size ? 'No matching activities' : 'No activities yet'}</h3>
          <p>${filters.size ? 'Try another society or shift date.' : 'Activities will appear here when a society publishes them.'}</p>
          ${filters.size ? '<a class="button secondary" href="#discover">View all activities</a>' : ''}</div>`}
    </section></div></div>`;
  const form = root.querySelector('form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const filters = discoveryQuery(new FormData(form));
    ctx.go(routeWithQuery('discover', filters));
  });
}

function registrationBadge(status) {
  return Object.hasOwn(statuses, status) ? `<span class="v-status status v-status-${status}">${statuses[status]}</span>` : '';
}

function shiftRow(ctx, shift, registration) {
  const { esc } = ctx;
  const { day, hours } = shiftDates(shift);
  return `<article class="v-shift-row" data-shift-row="${esc(shift.id)}" aria-label="${esc(`${day}, ${hours}`)}">
    <div class="v-shift-time"><h3>${esc(day)}</h3><p>${esc(hours)}</p></div>
    <div class="v-shift-capacity"><strong>${esc(shift.available_places)} of ${esc(shift.capacity)} places available</strong>
      <span>${esc(shift.waitlisted_count)} waiting</span></div>
    <div class="v-shift-action">${registration ? registrationBadge(registration.status) : ''}
      ${bookingControls(ctx, shift.id, registration, shift.available_places)}</div>
  </article>`;
}

async function activityDetail(ctx, id) {
  const { esc, root } = ctx;
  const [{ activity }, { registrations }] = await Promise.all([
    ctx.api(`/api/activities/${encodeURIComponent(id)}`), ctx.api('/api/me/registrations')
  ]);
  const mine = new Map(registrations.map((record) => [String(record.shift_id), record]));
  const from = ctx.query.get('from');
  let backRoute = routeWithQuery('discover', discoveryQuery(ctx.query));
  let backLabel = 'Back to activities';
  if (from === 'schedule') {
    backRoute = routeWithQuery('schedule', scheduleQuery(ctx.query));
    backLabel = 'Back to my schedule';
  } else if (from === 'calendar') {
    backRoute = routeWithQuery('calendar', new URLSearchParams({ date: ctx.query.get('date') || '' }));
    backLabel = 'Back to calendar';
  }
  root.innerHTML = `<div class="v-page v-details">
    <a href="#${esc(backRoute)}" class="button back-control v-back" aria-label="${esc(backLabel)}" title="${esc(backLabel)}">${backIcon}</a>
    <header class="v-detail-intro">
    <p class="v-society v-details-society">${esc(activity.society.name)}</p>
    <h1 class="page-heading">${esc(activity.title)}</h1>
    ${activity.description ? `<p class="page-intro v-description">${esc(activity.description)}</p>` : ''}
    </header>
    <section aria-labelledby="v-shifts">
      <div class="v-section-head"><div><h2 id="v-shifts">Shifts</h2><span class="v-results-count">${esc(activity.shifts.length)}</span></div>
        <small>Hong Kong time (HKT)</small></div>
      ${activity.shifts.length ? `<div class="v-shift-list">${activity.shifts.map((shift) => shiftRow(ctx, shift, mine.get(String(shift.id)))).join('')}</div>`
        : '<div class="empty-state"><h3>No shifts announced</h3><p>Check this activity again for shift dates.</p></div>'}
    </section></div>`;
  bindBookingControls(ctx);
}

function scheduleQuery(query) {
  const params = new URLSearchParams();
  const status = query.get('status');
  if (Object.hasOwn(statuses, status)) params.set('status', status);
  return params;
}

function scheduleRow(ctx, record, query) {
  const { esc } = ctx;
  const { shift } = record;
  const { day, hours } = shiftDates(shift);
  const detailQuery = new URLSearchParams(query);
  detailQuery.set('from', 'schedule');
  const url = routeWithQuery(`activity/${encodeURIComponent(shift.activity.id)}`, detailQuery);
  const attendance = { present: 'Present', absent: 'Absent' };
  return `<article class="v-schedule-row" data-shift-row="${esc(shift.id)}">
    <div class="v-schedule-date"><time datetime="${esc(shift.starts_at)}">${esc(day)}</time><span>${esc(hours)}</span></div>
    <div class="v-schedule-info"><p class="v-society">${esc(shift.society.name)}</p>
      <h3><a href="#${esc(url)}">${esc(shift.activity.title)}</a></h3></div>
    <div class="v-schedule-status">${registrationBadge(record.status)}
      ${Object.hasOwn(attendance, record.attendance) ? `<small>Attendance: ${attendance[record.attendance]}</small>` : ''}</div>
    ${record.status !== 'cancelled' ? bookingControls(ctx, shift.id, record) : ''}
  </article>`;
}

async function schedule(ctx) {
  const { root, esc } = ctx;
  const { registrations } = await ctx.api('/api/me/registrations');
  const query = scheduleQuery(ctx.query);
  const selected = query.get('status') || 'all';
  const visible = registrations.filter((record) => selected === 'all' || record.status === selected);
  visible.sort((a, b) => Date.parse(a.shift.starts_at) - Date.parse(b.shift.starts_at) || a.id - b.id);
  const emptyTitle = selected === 'all' ? 'No registrations yet' : `No ${statuses[selected].toLowerCase()} registrations`;
  const filters = Object.entries({ all: 'All', ...statuses }).map(([status, name]) => `<button type="button"
    data-status="${status}" aria-pressed="${status === selected}">${name}</button>`).join('');
  root.innerHTML = `<div class="v-page"><h1 class="page-heading">My schedule</h1>
    <div class="v-schedule-filters" role="group" aria-label="Filter registrations by status">${filters}</div>
    <section aria-labelledby="v-registrations">
      <div class="v-section-head"><div><h2 id="v-registrations">Registrations</h2><span class="v-results-count">${esc(visible.length)}</span></div>
      <small>Hong Kong time (HKT)</small></div>
      ${visible.length ? `<div class="v-schedule-list">${visible.map((record) => scheduleRow(ctx, record, query)).join('')}</div>`
        : `<div class="empty-state"><h3>${emptyTitle}</h3>
          ${!registrations.length ? '<p>Choose an activity and register for a shift.</p><a class="button primary" href="#discover">Discover activities</a>' : ''}</div>`}
    </section></div>`;
  root.querySelector('.v-schedule-filters').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-status]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    const query = new URLSearchParams();
    if (button.dataset.status !== 'all') query.set('status', button.dataset.status);
    ctx.go(routeWithQuery('schedule', query));
  });
  bindBookingControls(ctx);
}

export async function renderVolunteer(ctx, segments) {
  switch (segments[0]) {
    case 'discover': return discover(ctx);
    case 'activity': return activityDetail(ctx, segments[1]);
    case 'schedule': return schedule(ctx);
    case 'calendar': return renderCalendar(ctx);
    default: throw new Error('This volunteer page could not be found.');
  }
}
