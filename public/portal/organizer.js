import { backIcon } from './navigation-ui.js';

// All displayed and submitted shift times use Hong Kong time, independent of the browser's zone.
const zone = "Asia/Hong_Kong";
const longDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric"
});
const shortDate = new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short" });
const time = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const localParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  second: "2-digit", hourCycle: "h23"
});

function hongKongInput(iso) {
  if (!iso) return "";
  const parts = Object.fromEntries(localParts.formatToParts(new Date(iso)).map(p => [p.type, p.value]));
  const base = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  return parts.second === "00" ? base : `${base}:${parts.second}`;
}

function fieldError(form, message) {
  const output = form.querySelector("[data-error]");
  output.textContent = message;
  output.hidden = !message;
  if (message) output.focus();
}

function bindForm(ctx, form, submit) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!ctx.active() || form.dataset.pending) return;
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    const label = button.textContent;
    const editableControls = Array.from(form.elements).filter(control => !control.disabled);
    form.dataset.pending = "true";
    form.setAttribute("aria-busy", "true");
    for (const control of editableControls) control.disabled = true;
    button.textContent = "Saving…";
    fieldError(form, "");
    try {
      await submit(values);
    } catch (error) {
      if (ctx.active()) fieldError(form, error.message || "Could not save your changes. Try again.");
    } finally {
      delete form.dataset.pending;
      form.removeAttribute("aria-busy");
      for (const control of editableControls) control.disabled = false;
      button.textContent = label;
    }
  });
}

const errorSlot = '<p class="org-error" role="alert" tabindex="-1" data-error hidden></p>';
const registrationStates = { confirmed: "Confirmed", waitlisted: "Waitlisted", cancelled: "Cancelled" };
const attendanceStates = { unmarked: "Unmarked", present: "Present", absent: "Absent" };
const calendarDate = new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short", year: "numeric" });

function societyQuery(ctx) {
  const id = ctx.query.get("society_id");
  return id && /^\d+$/.test(id) ? `?society_id=${encodeURIComponent(id)}` : "";
}

function manageLink(ctx) {
  return `<a class="button back-control org-back" href="#manage${societyQuery(ctx)}" aria-label="Manage activities" title="Back to manage activities">${backIcon}</a>`;
}

function noAccess(ctx) {
  const canManage = managedSocieties(ctx).length > 0;
  const route = canManage ? 'manage' : 'discover';
  const label = canManage ? 'Manage activities' : 'Browse activities';
  ctx.root.innerHTML = `<div class="org-wrap"><h1 class="page-heading">Organizer access required</h1>
    <p class="page-intro">You can manage activities for societies where you are an organizer.</p>
    <a class="button back-control" href="#${route}" aria-label="${label}" title="${label}">${backIcon}</a></div>`;
}

function managedSocieties(ctx) {
  const ids = new Set((ctx.user?.memberships || []).filter(m => m.role === "organizer").map(m => String(m.society_id)));
  return ctx.societies.filter(society => ids.has(String(society.id)));
}

function deleteButton(ctx, activity) {
  return `<button type="button" class="button org-delete" data-delete-activity="${ctx.esc(activity.id)}">Delete activity</button>`;
}

function bindActivityDeletion(ctx, activities) {
  const dialog = document.createElement("dialog");
  dialog.className = "org-delete-dialog";
  dialog.setAttribute("aria-labelledby", "org-delete-title");
  dialog.setAttribute("aria-describedby", "org-delete-description");
  dialog.innerHTML = `<h2 id="org-delete-title">Delete activity?</h2>
    <p id="org-delete-description"></p>${errorSlot}
    <div class="org-activity-actions">
      <button type="button" class="button secondary" data-cancel autofocus>Cancel</button>
      <button type="button" class="button org-delete-confirm" data-confirm>Delete activity</button>
    </div>`;
  ctx.root.append(dialog);
  const cancel = dialog.querySelector("[data-cancel]");
  const confirm = dialog.querySelector("[data-confirm]");
  let selected;
  let pending = false;
  for (const button of ctx.root.querySelectorAll("[data-delete-activity]")) {
    button.addEventListener("click", () => {
      if (!ctx.active() || pending) return;
      selected = activities.find(activity => String(activity.id) === button.dataset.deleteActivity);
      if (!selected) return;
      dialog.querySelector("#org-delete-description").textContent =
        `Delete “${selected.title}” and all its shifts, registrations and attendance records? This cannot be undone.`;
      fieldError(dialog, "");
      dialog.showModal();
    });
  }
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (pending) event.preventDefault();
  });
  confirm.addEventListener("click", async () => {
    if (!ctx.active() || !selected || pending) return;
    pending = true;
    cancel.disabled = confirm.disabled = true;
    confirm.textContent = "Deleting…";
    dialog.setAttribute("aria-busy", "true");
    fieldError(dialog, "");
    try {
      await ctx.api(`/api/activities/${selected.id}`, { method: "DELETE" });
      if (!ctx.active()) return;
      dialog.close();
      ctx.notify("Activity deleted.");
      ctx.go(`manage${societyQuery(ctx)}`);
    } catch (error) {
      if (ctx.active()) fieldError(dialog, error.message || "Could not delete this activity. Try again.");
    } finally {
      pending = false;
      cancel.disabled = confirm.disabled = false;
      confirm.textContent = "Delete activity";
      dialog.removeAttribute("aria-busy");
    }
  });
}

async function dashboard(ctx, societies) {
  const selected = ctx.query.get("society_id");
  const visible = selected ? societies.filter(society => String(society.id) === selected) : societies;
  if (!visible.length) return noAccess(ctx);
  const query = societyQuery(ctx);
  const groups = await Promise.all(visible.map(async society => {
    const { activities } = await ctx.api(`/api/activities?society_id=${encodeURIComponent(society.id)}`);
    return { society, activities };
  }));
  if (!ctx.active()) return;
  const e = ctx.esc;
  const now = Date.now();
  const upcoming = groups.flatMap(group => group.activities.flatMap(activity => activity.shifts))
    .filter(shift => Date.parse(shift.starts_at) >= now);
  const openPlaces = upcoming.reduce((total, shift) => total + shift.available_places, 0);
  const waiting = upcoming.reduce((total, shift) => total + shift.waitlisted_count, 0);
  ctx.root.innerHTML = `<div class="org-wrap">
    <header class="org-heading"><h1 class="page-heading">Manage activities</h1>
      <a class="button primary" href="#manage/new${query}">Publish activity</a></header>
    ${societies.length > 1 ? `<form class="org-filter" aria-label="Filter by society">
      <label class="field"><span>Society</span><select name="society_id">
        <option value="">All managed societies</option>
        ${societies.map(s => `<option value="${e(s.id)}" ${String(s.id) === selected ? "selected" : ""}>${e(s.name)}</option>`).join("")}
      </select></label><button type="submit" class="button secondary">Apply filter</button></form>` : ""}
    <dl class="org-totals" aria-label="Upcoming shifts in the listed societies">
      <div><dt>Upcoming shifts</dt><dd>${upcoming.length}</dd></div>
      <div><dt>Open places on upcoming shifts</dt><dd>${openPlaces}</dd></div>
      <div><dt>Waitlist entries on upcoming shifts</dt><dd>${waiting}</dd></div>
    </dl>
    ${groups.map(({ society, activities }) => `<section class="org-group">
      <div class="org-section-heading"><h2>${e(society.name)}</h2>
        <span class="org-counter">${activities.length} ${activities.length === 1 ? "activity" : "activities"}</span></div>
      ${activities.length ? `<ul class="org-activities">${activities.map(activity => {
        const shifts = activity.shifts;
        const confirmed = shifts.reduce((sum, shift) => sum + shift.confirmed_count, 0);
        const waiting = shifts.reduce((sum, shift) => sum + shift.waitlisted_count, 0);
        const path = `#manage/activity/${e(activity.id)}`;
        return `<li><div class="org-activity-info"><a class="org-activity-link" href="${path}${query}">${e(activity.title)}</a>
          <div class="org-activity-stats"><span><strong>${shifts.length}</strong> ${shifts.length === 1 ? "shift" : "shifts"}</span>
          <span><strong>${confirmed}</strong> confirmed</span><span><strong>${waiting}</strong> waiting</span></div></div>
          <div class="org-activity-actions"><a class="button secondary" href="${path}/registrations${query}">View registrations</a>
            ${deleteButton(ctx, activity)}</div></li>`;
      }).join("")}</ul>` : '<p class="empty-state">This society has no activities yet.</p>'}</section>`).join("")}
    </div>`;
  bindActivityDeletion(ctx, groups.flatMap(group => group.activities));
  ctx.root.querySelector(".org-filter")?.addEventListener("submit", event => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("society_id");
    ctx.go(value ? `manage?society_id=${encodeURIComponent(value)}` : "manage");
  });
}

function activityFields(ctx, activity = {}) {
  return `<label class="field"><span>Activity title</span>
    <input name="title" type="text" maxlength="255" required value="${ctx.esc(activity.title || "")}"></label>
    <label class="field"><span>Description</span>
    <textarea name="description" rows="4">${ctx.esc(activity.description || "")}</textarea></label>`;
}

function newActivity(ctx, societies) {
  const e = ctx.esc;
  const selected = ctx.query.get("society_id");
  ctx.root.innerHTML = `<div class="org-wrap">${manageLink(ctx)}
    <h1 class="page-heading">Publish activity</h1>
    <form class="org-form org-new-form">
      <label class="field"><span>Society</span><select name="society_id" required>
      ${societies.map(s => `<option value="${e(s.id)}" ${String(s.id) === selected ? "selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      ${activityFields(ctx)}
      <fieldset class="org-first-shift"><legend>First shift</legend>${shiftFields(ctx)}</fieldset>
      ${errorSlot}<div class="actions"><button class="button primary" type="submit">Publish activity</button>
        <a class="button quiet" href="#manage${societyQuery(ctx)}">Cancel</a></div>
    </form></div>`;
  bindForm(ctx, ctx.root.querySelector("form"), async data => {
    const body = { title: data.get("title"), description: data.get("description"), society_id: data.get("society_id"),
      initial_shift: shiftAttributes(data) };
    const { activity } = await ctx.api("/api/activities", { method: "POST", body });
    if (!ctx.active()) return;
    ctx.notify("Activity published. Volunteers can now register for its first shift.");
    const returnFilter = selected ? `?society_id=${encodeURIComponent(activity.society_id)}` : "";
    ctx.go(`manage/activity/${activity.id}${returnFilter}`);
  });
}

function shiftFields(ctx, shift = {}) {
  const locked = (shift.confirmed_count || 0) + (shift.waitlisted_count || 0) > 0;
  const hint = locked ? `aria-describedby="org-lock-${ctx.esc(shift.id)}"` : "";
  return `<div class="org-time-fields">
    <label class="field"><span>Starts (HKT)</span>
      <input type="datetime-local" name="starts_at" step="1" required ${hint} ${locked ? "disabled" : ""}
        value="${ctx.esc(hongKongInput(shift.starts_at))}"></label>
    <label class="field"><span>Ends (HKT)</span>
      <input type="datetime-local" name="ends_at" step="1" required ${hint} ${locked ? "disabled" : ""}
        value="${ctx.esc(hongKongInput(shift.ends_at))}"></label></div>
    ${locked ? `<p class="org-hint" id="org-lock-${ctx.esc(shift.id)}">Shift times are locked while volunteers are registered or waiting.</p>` : ""}
    <label class="field org-capacity"><span>Capacity</span>
      <input type="number" inputmode="numeric" name="capacity" min="1"
        max="2147483647" step="1" required value="${ctx.esc(shift.capacity ?? "")}"></label>`;
}

function shiftAttributes(data, shift = {}) {
  const attributes = { capacity: Number(data.get("capacity")) };
  // Preserve the stored precision when an organizer edits only capacity.
  for (const key of ["starts_at", "ends_at"]) {
    const value = data.get(key);
    if (value && value !== hongKongInput(shift[key])) attributes[key] = `${value}+08:00`;
  }
  const start = attributes.starts_at || shift.starts_at;
  const end = attributes.ends_at || shift.ends_at;
  if (Date.parse(end) <= Date.parse(start)) throw new Error("The end must be later than the start.");
  return attributes;
}

function shiftCard(ctx, shift) {
  const e = ctx.esc;
  const start = new Date(shift.starts_at);
  const end = new Date(shift.ends_at);
  const endDate = longDate.format(start) === longDate.format(end) ? "" : shortDate.format(end) + " ";
  const [day, month] = shortDate.format(start).split(" ");
  const item = document.createElement("li");
  item.className = "org-shift";
  item.innerHTML = `<header class="org-shift-head">
    <div class="org-date" aria-hidden="true"><span>${e(month)}</span><strong>${e(day)}</strong></div>
    <div class="org-shift-title"><h3>${e(longDate.format(start))}</h3>
      <p>${e(time.format(start))} – ${e(endDate + time.format(end))} HKT</p></div>
    <div class="org-shift-counts"><strong>${e(shift.confirmed_count)} / ${e(shift.capacity)} confirmed</strong>
      <meter aria-hidden="true" min="0" max="${e(shift.capacity)}" value="${e(shift.confirmed_count)}"></meter>
      <span>${e(shift.waitlisted_count)} waiting</span></div></header>
    <details class="org-disclosure org-edit-shift"><summary>Edit shift</summary>
      <form class="org-form">${shiftFields(ctx, shift)}${errorSlot}
        <button class="button secondary" type="submit">Save shift</button></form>
    </details>
    <details class="org-disclosure org-roster"><summary>View roster</summary>
      <div data-roster></div>
    </details>`;
  return item;
}

function rosterContent(ctx, rows) {
  if (!rows.length) return '<p class="org-hint">Nobody has registered for this shift yet.</p>';
  const e = ctx.esc;
  return `<ul class="org-roster-list">${rows.map(row => {
    const name = row.user.name;
    return `<li><div class="org-person"><strong>${e(name)}</strong><span>${e(registrationStates[row.status] || row.status)}</span></div>
      ${row.status === "confirmed" ? `<form class="org-attendance" data-registration="${e(row.id)}">
        <label class="field"><span>Attendance<span class="org-visually-hidden"> for ${e(name)}</span></span>
        <select name="attendance">${Object.entries(attendanceStates).map(([value, label]) =>
          `<option value="${value}" ${row.attendance === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        <button class="button secondary" type="submit">Save attendance</button>${errorSlot}</form>` : ""}
    </li>`;
  }).join("")}</ul>`;
}

function bindRoster(ctx, details, shiftId) {
  const container = details.querySelector("[data-roster]");
  let pending = false;
  async function load() {
    if (pending || !ctx.active()) return;
    pending = true;
    container.innerHTML = '<p role="status" class="org-hint">Loading roster…</p>';
    try {
      const { registrations } = await ctx.api(`/api/shifts/${shiftId}/registrations`);
      if (!ctx.active()) return;
      container.innerHTML = `<div class="org-section-heading org-roster-heading"><h4>Roster</h4>
        <button class="button quiet" type="button" data-refresh>Refresh roster</button></div>
        ${rosterContent(ctx, registrations)}`;
      const refresh = container.querySelector("[data-refresh]");
      let writes = 0;
      for (const form of container.querySelectorAll("form")) {
        bindForm(ctx, form, async data => {
          writes++;
          refresh.disabled = true;
          try {
            await ctx.api(`/api/registrations/${form.dataset.registration}/attendance`, {
              method: "PATCH", body: { attendance: data.get("attendance") }
            });
            if (ctx.active()) ctx.notify("Attendance saved.");
          } finally {
            refresh.disabled = --writes > 0;
          }
        });
      }
      refresh.addEventListener("click", load);
    } catch (error) {
      if (!ctx.active()) return;
      container.innerHTML = `<p class="org-error" role="alert">${ctx.esc(error.message || "Could not load the roster.")}</p>
        <button type="button" class="button secondary">Retry roster</button>`;
      container.querySelector("button").addEventListener("click", load);
    } finally {
      pending = false;
    }
  }
  details.addEventListener("toggle", () => { if (details.open && !container.childElementCount) load(); });
}

function registrationTime(ctx, iso) {
  const date = new Date(iso);
  return `<time datetime="${ctx.esc(iso)}">${calendarDate.format(date)}, ${time.format(date)} HKT</time>`;
}

function activityRosterTable(ctx, rows) {
  const e = ctx.esc;
  return `<div class="org-table-scroll" role="region" aria-label="Registration details" tabindex="0">
    <table class="org-registration-table" aria-label="Activity registrations">
      <thead><tr><th scope="col">Volunteer</th><th scope="col">Shift</th><th scope="col">Registration</th>
        <th scope="col">Attendance</th><th scope="col">Record history</th></tr></thead>
      <tbody>${rows.map(row => {
        const start = new Date(row.shift.starts_at);
        const end = new Date(row.shift.ends_at);
        const endDay = calendarDate.format(start) === calendarDate.format(end) ? "" : calendarDate.format(end) + ", ";
        const state = registrationStates[row.status];
        const queue = row.status === "waitlisted" ? `
          <small>Waitlist position ${e(row.waitlist_position)}</small>
          <small>Queued ${registrationTime(ctx, row.queued_at)}</small>` : "";
        return `<tr><th scope="row"><strong>${e(row.user.name)}</strong><small>${e(row.user.email)}</small></th>
          <td><strong>${calendarDate.format(start)}</strong>
            <small>${time.format(start)} – ${endDay}${time.format(end)} HKT</small></td>
          <td><span class="org-booking-state" data-state="${e(row.status)}">${e(state)}</span>${queue}</td>
          <td>${row.status === "confirmed" ? e(attendanceStates[row.attendance]) : "Not applicable"}</td>
          <td><small>First registered</small>${registrationTime(ctx, row.created_at)}
            <small>Last updated</small>${registrationTime(ctx, row.updated_at)}</td></tr>`;
      }).join("")}</tbody></table></div>`;
}

async function activityRegistrations(ctx, activity) {
  const path = `/api/activities/${activity.id}/registrations`;
  const first = await ctx.api(path);
  if (!ctx.active()) return;
  let rows = first.registrations;
  const e = ctx.esc;
  ctx.root.innerHTML = `<div class="org-wrap">${manageLink(ctx)}
    <header class="org-heading"><div><p class="eyebrow">${e(activity.society.name)}</p>
      <h1 class="page-heading">Registrations</h1>
      <a class="org-activity-link" href="#manage/activity/${e(activity.id)}${societyQuery(ctx)}">${e(activity.title)}</a></div>
      <button type="button" class="button secondary" data-refresh-registrations>Refresh registrations</button></header>
    <section class="org-group org-registrations">
      <div class="org-roster-filters"><label class="field"><span>Find a volunteer</span>
        <input type="search" name="volunteer" placeholder="Name or email"></label>
        <label class="field"><span>Registration status</span><select name="status"><option value="">All statuses</option>
          ${Object.entries(registrationStates).map(([value,label]) => `<option value="${value}">${label}</option>`).join("")}
        </select></label></div>
      <p class="org-record-count" role="status"></p>
      <div data-registration-results></div>
      <p class="org-error" data-roster-error role="alert" hidden></p>
    </section></div>`;
  const root = ctx.root;
  const search = root.querySelector('[name="volunteer"]');
  const status = root.querySelector('[name="status"]');
  const results = root.querySelector("[data-registration-results]");
  function draw() {
    const term = search.value.trim().toLowerCase();
    const filtered = rows.filter(row => (!status.value || row.status === status.value) &&
      `${row.user.name} ${row.user.email}`.toLowerCase().includes(term));
    root.querySelector(".org-record-count").textContent = `${filtered.length} of ${rows.length} registration${rows.length === 1 ? "" : "s"}`;
    results.innerHTML = filtered.length ? activityRosterTable(ctx, filtered) : `<p class="empty-state">${rows.length
      ? "No registrations match these filters." : "Nobody has registered for this activity yet."}</p>`;
  }
  search.addEventListener("input", draw);
  status.addEventListener("change", draw);
  draw();
  const refresh = root.querySelector("[data-refresh-registrations]");
  refresh.addEventListener("click", async () => {
    if (refresh.disabled || !ctx.active()) return;
    refresh.disabled = true;
    refresh.textContent = "Refreshing…";
    const errorBox = root.querySelector("[data-roster-error]");
    errorBox.hidden = true;
    try {
      const result = await ctx.api(path);
      if (!ctx.active()) return;
      rows = result.registrations;
      draw();
      ctx.notify("Registrations refreshed.");
    } catch (error) {
      if (!ctx.active()) return;
      if (error.status === 403) return noAccess(ctx);
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      refresh.disabled = false;
      refresh.textContent = "Refresh registrations";
    }
  });
}

async function activityPage(ctx, societies, id, page) {
  const path = `/api/activities/${id}`;
  const { activity } = await ctx.api(path);
  if (!ctx.active()) return;
  if (!societies.some(s => String(s.id) === String(activity.society_id))) return noAccess(ctx);
  if (page === "registrations") return activityRegistrations(ctx, activity);
  const e = ctx.esc;
  ctx.root.innerHTML = `<div class="org-wrap">${manageLink(ctx)}
    <div class="org-overview"><div class="org-activity-heading"><p class="eyebrow">${e(activity.society.name)}</p>
      <h1 class="page-heading" data-title>${e(activity.title)}</h1>
      <p class="page-intro org-description" data-description ${activity.description ? "" : "hidden"}>${e(activity.description || "")}</p>
    </div>
    <div class="org-activity-actions org-overview-actions">
      <a class="button secondary" href="#manage/activity/${e(id)}/registrations${societyQuery(ctx)}">View registrations</a>
      ${deleteButton(ctx, activity)}</div>
    <details class="org-disclosure org-activity-edit"><summary>Edit activity</summary>
      <form class="org-form">${activityFields(ctx, activity)}${errorSlot}
        <button class="button secondary" type="submit">Save activity</button></form></details></div>
    <section class="org-shifts"><h2>Shifts</h2>
      <details class="org-disclosure org-add-shift"><summary>Add shift</summary>
        <form class="org-form">${shiftFields(ctx)}${errorSlot}
          <button class="button primary" type="submit">Create shift</button></form></details>
      <p class="empty-state" data-no-shifts>Add the first shift to open this activity for registration.</p>
      <ul class="org-shift-list" data-shifts></ul></section></div>`;
  const root = ctx.root;
  bindActivityDeletion(ctx, [activity]);
  const edit = root.querySelector(".org-activity-edit");
  bindForm(ctx, edit.querySelector("form"), async data => {
    const result = await ctx.api(path, { method: "PATCH", body: Object.fromEntries(data) });
    if (!ctx.active()) return;
    activity.title = result.activity.title;
    root.querySelector("[data-title]").textContent = result.activity.title;
    const description = root.querySelector("[data-description]");
    description.textContent = result.activity.description;
    description.hidden = !result.activity.description;
    edit.open = false;
    edit.querySelector("summary").focus();
    ctx.notify("Activity saved.");
  });

  const list = root.querySelector("[data-shifts]");
  function placeShift(shift, previous) {
    const card = shiftCard(ctx, shift);
    card.dataset.start = shift.starts_at;
    card.dataset.id = String(shift.id);
    previous?.remove();
    const next = Array.from(list.children).find(other => {
      const delta = Date.parse(other.dataset.start) - Date.parse(shift.starts_at);
      return delta > 0 || (delta === 0 && Number(other.dataset.id) > Number(shift.id));
    });
    list.insertBefore(card, next || null);
    root.querySelector("[data-no-shifts]").hidden = true;
    const detail = card.querySelector(".org-edit-shift");
    bindForm(ctx, detail.querySelector("form"), async data => {
      await ctx.api(`/api/shifts/${shift.id}`, { method: "PATCH", body: shiftAttributes(data, shift) });
      if (!ctx.active()) return;
      // Capacity changes can promote waiting volunteers. Read the server's resulting counts.
      try {
        const result = await ctx.api(path);
        if (!ctx.active()) return;
        const updated = result.activity.shifts.find(value => String(value.id) === String(shift.id));
        if (updated) placeShift(updated, card).querySelector(".org-edit-shift summary").focus();
        ctx.notify("Shift saved.");
      } catch {
        if (ctx.active()) ctx.notify("Shift saved. Refresh this page to see updated places.");
      }
    });
    bindRoster(ctx, card.querySelector(".org-roster"), shift.id);
    return card;
  }
  for (const shift of activity.shifts) placeShift(shift);
  const add = root.querySelector(".org-add-shift");
  const addForm = add.querySelector("form");
  bindForm(ctx, addForm, async data => {
    const { shift } = await ctx.api(`${path}/shifts`, { method: "POST", body: shiftAttributes(data) });
    if (!ctx.active()) return;
    placeShift({ ...shift, confirmed_count: 0, waitlisted_count: 0 });
    addForm.reset();
    add.open = false;
    add.querySelector("summary").focus();
    ctx.notify("Shift created.");
  });
}

export async function renderOrganizer(ctx, segments) {
  const societies = managedSocieties(ctx);
  if (!societies.length) return noAccess(ctx);
  if (segments.length === 1) return dashboard(ctx, societies);
  if (segments[1] === "new" && segments.length === 2) return newActivity(ctx, societies);
  if (segments[1] === "activity" && /^\d+$/.test(segments[2]) &&
      (segments.length === 3 || (segments.length === 4 && segments[3] === "registrations"))) {
    return activityPage(ctx, societies, segments[2], segments[3]);
  }
  ctx.root.innerHTML = `<div class="org-wrap"><h1 class="page-heading">Page not found</h1>${manageLink(ctx)}</div>`;
}
