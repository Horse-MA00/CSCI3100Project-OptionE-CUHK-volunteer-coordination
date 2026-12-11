import { renderVolunteer } from "./volunteer.js";
import { renderOrganizer } from "./organizer.js";
import { backIcon } from "./navigation-ui.js";

const main = document.querySelector("main");
const nav = document.querySelector("#account-nav");
const notice = document.querySelector("#notice");
let user = null;
let csrf = "";
let generation = 0;
let resume = "";
let noticeTimer;
let lastRoute = "";
const sessions = "BroadcastChannel" in window ? new BroadcastChannel("shiftboard-session") : null;

const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, ch => escapes[ch]);
const isOrganizer = account => account?.memberships.some(m => m.role === "organizer");
const volunteerRoutes = ["discover", "activity", "calendar", "schedule"];
const home = () => isOrganizer(user) ? "manage" : "discover";

function notify(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.textContent = ""; }, 6500);
}

async function api(path, { method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  if (method !== "GET") {
    headers["Content-Type"] = "application/json";
    headers["X-CSRF-Token"] = csrf;
  }
  let response;
  try {
    response = await fetch(path, {
      method, headers, credentials: "same-origin", cache: "no-store",
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new Error("Could not connect to Shiftboard. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (data.csrf_token) csrf = data.csrf_token;
    if (response.status === 401 && path !== "/api/session" && user) {
      resume = location.hash.slice(1);
      user = null;
      go("signin");
    }
    const details = Object.entries(data.details || {}).map(([field, msgs]) => field + " " + [].concat(msgs).join(", "));
    const error = new Error([data.error || "The request could not be completed.", ...details].join(" "));
    error.status = response.status;
    throw error;
  }
  return data;
}

function setSession(data) {
  user = data.user;
  csrf = data.csrf_token;
}

function go(route) {
  if (location.hash.slice(1) === route) return renderPage();
  location.hash = route;
}

function replaceRoute(route) {
  history.replaceState(null, "", "#" + route);
}

function updateNavigation(section) {
  document.body.classList.toggle("in-workspace", Boolean(user));
  nav.hidden = !user;
  document.querySelector(".masthead .brand").href = "#" + (user ? home() : "signin");
  if (!user) {
    nav.replaceChildren();
    return;
  }
  const organizer = isOrganizer(user);
  const links = organizer ? [
    ["manage", "Manage activities", '<rect x="3" y="6" width="18" height="15" rx="2"/><path d="M8 6V3h8v3M3 11h18"/>'],
    ["manage/new", "Publish activity", '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 7v10M7 12h10"/>']
  ] : [
    ["discover", "Activities", '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>'],
    ["calendar", "Calendar", '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m3 0h2"/>'],
    ["schedule", "My schedule", '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>']
  ];
  nav.innerHTML = '<nav aria-label="Main navigation">' + links.map(([route, label, icon]) => {
    const selected = section === route || (route === "discover" && section === "activity");
    return '<a href="#' + route + '"' + (selected ? ' aria-current="page"' : '') + '><svg aria-hidden="true" viewBox="0 0 24 24">' + icon + '</svg>' + label + '</a>';
  }).join("") + '</nav><div class="account"><div class="account-identity"><span>' + (organizer ? "Society organizer" : "Volunteer") + '</span><strong class="user-name">' + esc(user.name) + '</strong></div><button type="button" class="signout">Sign out</button></div>';
  nav.querySelector(".signout").onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      setSession(await api("/api/session", { method: "DELETE" }));
      resume = "";
      sessions?.postMessage("changed");
      notify("Signed out.");
      replaceRoute("signin");
      await renderPage();
    } catch (error) {
      button.disabled = false;
      notify(error.message);
    }
  };
}

const demos = [
  ["Volunteer A", "Alex Demo", "volunteer.a"],
  ["Volunteer B", "Blair Demo", "volunteer.b"],
  ["Arts organizer", "Harbour Arts Society", "arts.organizer"],
  ["Garden organizer", "Campus Garden Society", "garden.organizer"]
];

function renderAuth(root, signup) {
  const title = signup ? "Create account" : "Sign in";
  const showDemo = !signup && document.body.dataset.demoAccounts === "true";
  root.className = showDemo ? "auth-layout" : "auth-layout auth-single";
  root.innerHTML = `
    <section class="auth-panel">
      <h1>${title}</h1>
      <p class="auth-sub">${signup ? "Create a volunteer account to join student society shifts." : "Book a volunteer shift or manage activities for your student society."}</p>
      <form id="auth-form" method="post">
        ${signup ? '<label class="field" for="full-name">Full name<input name="name" id="full-name" autocomplete="name" maxlength="255" required></label>' : ""}
        <label class="field" for="email">Email<input id="email" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="name@example.com" maxlength="254" required></label>
        <label class="field" for="password">Password<input id="password" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" ${signup ? 'minlength="8" aria-describedby="password-hint"' : ""} required></label>
        ${signup ? '<small id="password-hint">Use at least 8 characters.</small>' : ""}
        <p class="form-error" role="alert" hidden></p>
        <button class="button primary auth-submit" type="submit">${title}</button>
      </form>
      <p class="switch-auth">${signup ? 'Already have an account? <a href="#signin">Sign in</a>' : 'New to Shiftboard? <a href="#signup">Create account</a>'}</p>
    </section>
    ${showDemo ? '<section class="demos" aria-labelledby="demo-heading"><h2 id="demo-heading">Try a demo account</h2><p class="demo-intro">Choose a role to sign in with sample data.</p><div class="demo-grid">' + demos.map(([role, name], i) =>
        '<button class="demo-choice" type="button" data-demo="' + i + '"><strong>' + role + '</strong><span>' + name + '</span><i aria-hidden="true">↗</i></button>').join("") + '</div></section>' : ""}`;
  const form = root.querySelector("form");
  let pending = false;
  const submit = async (payload, button) => {
    if (pending) return;
    pending = true;
    const errorBox = form.querySelector(".form-error");
    errorBox.hidden = true;
    root.querySelectorAll("button").forEach(b => b.disabled = true);
    const text = button.textContent;
    if (button.type === "submit") button.textContent = signup ? "Creating account…" : "Signing in…";
    try {
      setSession(await api(signup ? "/api/signup" : "/api/session", { method: "POST", body: payload }));
      clearTimeout(noticeTimer);
      notice.textContent = "";
      sessions?.postMessage("changed");
      const target = resume || home();
      resume = "";
      replaceRoute(target);
      await renderPage();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      pending = false;
      if (button.type === "submit") button.textContent = text;
      root.querySelectorAll("button").forEach(b => b.disabled = false);
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    submit(Object.fromEntries(new FormData(form)), form.querySelector("button"));
  };
  for (const button of root.querySelectorAll("[data-demo]")) {
    button.onclick = () => submit({ email: demos[Number(button.dataset.demo)][2] + "@example.test", password: "VolunteerDemo27!" }, button);
  }
}

async function renderPage() {
  const id = ++generation;
  const calendarFocus = document.activeElement?.dataset.calendarFocus;
  main.setAttribute("aria-busy", "true");
  const root = document.createElement("div");
  root.className = "workspace";
  let raw = location.hash.slice(1);
  const [path, search = ""] = raw.split("?");
  let segments = path.split("/");
  try {
    const session = await api("/api/session");
    if (id !== generation) return;
    setSession(session);
    if (!user) {
      if (raw && !["signin", "signup"].includes(path)) resume = raw;
      const target = path === "signup" ? "signup" : "signin";
      if (raw !== target) replaceRoute(target);
      raw = target;
      updateNavigation(target);
      renderAuth(root, target === "signup");
    } else {
      if (!path || ["signin", "signup"].includes(path) || (isOrganizer(user) && volunteerRoutes.includes(segments[0]))) {
        raw = home();
        segments = [raw];
        replaceRoute(raw);
      }
      updateNavigation(segments[0] === "manage" && segments[1] === "new" ? "manage/new" : segments[0]);
      const needsSocieties = ["discover", "manage"].includes(segments[0]);
      const { societies } = needsSocieties ? await api("/api/societies") : { societies: [] };
      if (id !== generation) return;
      const ctx = { root, user, societies, api, go, notify, esc, query: new URLSearchParams(search),
        refresh: renderPage, active: () => id === generation,
        replaceCurrentRoute(route) { replaceRoute(route); lastRoute = route; } };
      if (segments[0] === "manage") {
        await renderOrganizer(ctx, segments);
      } else if (volunteerRoutes.includes(segments[0])) {
        await renderVolunteer(ctx, segments);
      } else {
        throw new Error("Page not found.");
      }
    }
    if (id !== generation) return;
    main.replaceChildren(root);
    document.title = (root.querySelector("h1")?.textContent || "Activities") + " · Shiftboard";
    if (lastRoute && lastRoute !== raw) {
      const withinCalendar = path === "calendar" && lastRoute.split("?")[0] === "calendar" && segments[0] === "calendar";
      const control = withinCalendar && calendarFocus && (calendarFocus === "day"
        ? root.querySelector(".cal-day.is-selected")
        : root.querySelector(`[data-calendar-focus="${CSS.escape(calendarFocus)}"]`));
      if (control && !control.disabled) {
        control.focus({ preventScroll: true });
      } else {
        main.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    }
    lastRoute = raw;
  } catch (error) {
    if (id !== generation) return;
    root.className = "workspace";
    root.innerHTML = '<section class="panel error-view"><h1>Unable to open this page</h1><p role="alert">' + esc(error.message) + '</p><div class="actions"><button class="button primary" type="button">Try again</button><a class="button back-control" href="#' + (user ? home() : "signin") + '" aria-label="Return to home" title="Return to home">' + backIcon + '</a></div></section>';
    root.querySelector("button").onclick = renderPage;
    main.replaceChildren(root);
  } finally {
    if (id === generation) main.removeAttribute("aria-busy");
  }
}

document.querySelector(".skip-link").onclick = event => { event.preventDefault(); main.focus(); };
document.addEventListener("click", event => {
  const link = event.target.closest?.('a[href^="#"]');
  if (link && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey && link.hash === location.hash) {
    event.preventDefault();
    renderPage();
  }
});
window.addEventListener("hashchange", renderPage);
if (sessions) sessions.onmessage = () => { main.replaceChildren(); renderPage(); };
window.addEventListener("pageshow", event => { if (event.persisted) renderPage(); });
renderPage();
