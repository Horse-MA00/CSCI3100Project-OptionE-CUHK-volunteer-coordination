# Shiftboard · CUHK Volunteer Coordination

[![Backend](https://github.com/Horse-MA00/CSCI3100Project-OptionE-CUHK-volunteer-coordination/actions/workflows/backend.yml/badge.svg?branch=main)](https://github.com/Horse-MA00/CSCI3100Project-OptionE-CUHK-volunteer-coordination/actions/workflows/backend.yml?query=branch%3Amain)

Shiftboard is a CSCI 3100 course project for coordinating volunteer shifts across CUHK student societies. Volunteers discover activities and manage registrations; society organizers publish activities, manage capacity and review attendance.

| Group | Topic | Members |
| --- | --- | --- |
| 27 | Option E — Volunteer Coordination | Ha Chun Wai; Ma Ho Tsun |

## Submission record

| Deliverable | Status |
| --- | --- |
| Repository | [Horse-MA00/CSCI3100Project-OptionE-CUHK-volunteer-coordination](https://github.com/Horse-MA00/CSCI3100Project-OptionE-CUHK-volunteer-coordination) — private; the group must grant the TA access. |
| Source version | Published on `main`. Obtain the exact reviewed submission SHA with `git rev-parse HEAD` and submit that value. |
| Deployed application | [Shiftboard on Railway](https://csci3100project-optione-cuhk-volunteer-coordinat-production.up.railway.app/) — use the demo accounts listed below. |
| 2–3 minute demonstration video | **Pending recording and an accessible video link/upload.** |
| Final candidate CI run | [Backend runs on main](https://github.com/Horse-MA00/CSCI3100Project-OptionE-CUHK-volunteer-coordination/actions/workflows/backend.yml?query=branch%3Amain). Open the run whose head SHA matches the submitted commit; its summary and `backend-coverage` artifact provide the CI evidence. The badge above reflects the latest workflow status. |

Complete the pending entries before submission and keep the deployed application and shared links accessible until grading is complete. Only one submission is required for this group.

## Features and structure

| Role | Available workflow |
| --- | --- |
| Volunteer | Sign up/sign in; filter activities by society and Hong Kong date; view shifts and availability; register or join a waiting list; cancel; inspect registration status, attendance and a personal schedule. |
| Volunteer calendar | A monthly view combines personal confirmed/waitlisted shifts with upcoming opportunities that do not clash with confirmed bookings. It includes a daily agenda, overnight shifts and mobile keyboard/focus navigation. |
| Society organizer | Manage activities for authorized societies; publish an activity with its first shift; edit or delete activities; add/edit shifts and capacity; search/filter registrations; inspect volunteer details and mark attendance. |

Both roles use the same desktop sidebar and responsive mobile navigation. Return controls use a shared left-arrow icon with accessible destination labels; links preserve the relevant society filter, schedule status or calendar date.

Organizers can choose **Delete activity** from their management list or an activity's detail page. A confirmation names the activity and explains that its shifts, registrations and attendance records will also be permanently removed. Cancel or Escape leaves the activity unchanged. Only organizers of the owning society can delete it. Deletion is atomic and rechecks affected volunteers' other waiting lists in signup order when confirmed bookings are released. Other users must refresh their view to see the change.

The browser uses native JavaScript modules and CSS in `public/portal/`. Rails serves the HTML entry point and JSON API. Controllers in `app/controllers/api/` enforce authentication and society permissions and expose the calendar query; services in `app/services/` implement booking, capacity and attendance rules; Active Record models persist data in MySQL. No frontend build step is required.

The browser fetches the society list only for activity discovery and organizer routes. Activity details, personal schedules and calendar navigation use their own endpoint responses without an additional society-list request. Session checks still run on page navigation, and stale asynchronous responses cannot replace a newer page.

## Versions and prerequisites

| Component | Version |
| --- | --- |
| Ruby / Bundler | 3.3.8 / 2.6.9 in the Docker image |
| Ruby on Rails | 8.1.4.1, locked in `Gemfile.lock` |
| Database | MySQL 8.4 |
| Browser test runner | Playwright 1.62.1, locked in `test/browser/package-lock.json` |

For the application, install Git, Docker with Compose v2, and OpenSSL, and start Docker's engine. The setup commands below use a POSIX shell (macOS, Linux or WSL). Ruby and MySQL run inside containers; no host Ruby installation is needed. Optional browser tests additionally require Node.js 20 or later, npm and Google Chrome.

## Start from a fresh clone

Authenticate to GitHub with an account that can read the private repository, then run:

```sh
git clone https://github.com/Horse-MA00/CSCI3100Project-OptionE-CUHK-volunteer-coordination.git
cd CSCI3100Project-OptionE-CUHK-volunteer-coordination
bin/setup
```

`bin/setup` creates an ignored `.env` file with a randomly generated database password only when no `.env` file or exported `MYSQL_PASSWORD` is already supplied. It then builds the web image, prepares the database, seeds fictional demo data and waits for the application health check. Existing database credentials and data are preserved. Keep `.env` local; it is not part of the submission.

Open **[http://localhost:3100/](http://localhost:3100/)** and choose a demo account or enter the credentials below. The health endpoint is **[http://localhost:3100/up](http://localhost:3100/up)**. MySQL is available only within the Compose network, and the web port is bound to the local machine.

For the equivalent manual setup, run the following from the repository root. Do not change `MYSQL_PASSWORD` after the MySQL volume has been initialized unless you also rotate the database user's password.

```sh
if [ ! -e .env ] && [ -z "${MYSQL_PASSWORD:-}" ]; then
  (umask 077; printf 'MYSQL_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env)
fi
docker compose build web
docker compose run --rm web bin/rails db:prepare
docker compose run --rm web bin/rails db:seed
docker compose up -d --wait web
```

Useful lifecycle commands:

```sh
docker compose logs web
docker compose stop
docker compose up -d web
```

Stopping the services preserves the named database volume. To create an independent review instance without touching an existing one, use a different Compose project and port in that shell:

```sh
export COMPOSE_PROJECT_NAME=shiftboard-review
export APP_PORT=3102
bin/setup
```

Open `http://localhost:3102/` for that instance and keep these environment variables set when running its later Compose commands. An existing browser tab may cache CSS or JavaScript; use a hard reload after source changes (Safari on macOS: Command–Option–R).

## Production deployment

The live course demonstration is available at [Shiftboard on Railway](https://csci3100project-optione-cuhk-volunteer-coordinat-production.up.railway.app/). Sign in with the volunteer or society organizer credentials in [Demo seed and accounts](#demo-seed-and-accounts).

Create a Docker web service from this repository using the root `Dockerfile`. The server binds to `0.0.0.0`; use the port shown in its startup logs for the public domain's target port. The Docker service runs the image, not `compose.yaml`, so provision a separate reachable MySQL 8.4 database with persistent storage and a database named `volunteer_production`.

Configure these environment variables on the web service before starting production:

| Variable | Value |
| --- | --- |
| `RAILS_ENV` | `production`; the Dockerfile deliberately leaves the environment selectable for local development and testing. |
| `SECRET_KEY_BASE` | A stable secret generated with `bundle exec rails secret`; store it in the deployment platform's environment variables, never in Git. |
| `MYSQL_HOST`, `MYSQL_PORT` | The reachable MySQL hostname and port, normally `3306`. The local Compose hostname `db` only works inside its local Docker network. |
| `MYSQL_USER`, `MYSQL_PASSWORD` | Credentials with access to `volunteer_production`. |
| `ENABLE_DEMO_SEEDS` | `1` only for this fictional course demonstration, when running its seed. |

Railway supplies `RAILWAY_PUBLIC_DOMAIN` when a public domain is configured. The application allows that exact hostname in Rails HostAuthorization, while retaining the local development defaults. Additional domains require explicit allowlist entries. See [Railway environment variables](https://docs.railway.com/variables/reference) and [Rails HostAuthorization](https://guides.rubyonrails.org/configuring.html#actiondispatch-hostauthorization).

After provisioning the database, run these commands in a deployment environment with the same production variables and database access:

```sh
bundle exec rails db:migrate
# For the course demonstration, with ENABLE_DEMO_SEEDS=1:
bundle exec rails db:seed
```

Use `/up` as the health-check path, then verify the actual HTTPS homepage, sign-in, activities and both organizer accounts. `/up` alone does not verify database connectivity. Keep the database persistent across deployments. A `Blocked hosts` error means the request reached Rails but its hostname was rejected; deploy the host configuration change and confirm the service's environment variables. Do not switch an existing development deployment to production until its production database and secret are configured.

## Demo seed and accounts

A **demo seed** is the program in `db/seeds.rb` that creates fictional data for manual testing. It makes a fresh installation usable immediately; it is not a copy of the developers' database or real volunteer information.

All eight fictional accounts initially use the password **`VolunteerDemo27!`**. The four main demonstration accounts are:

| Email | Name | Role / organization |
| --- | --- | --- |
| `volunteer.a@example.test` | Alex Demo | Volunteer across both societies |
| `volunteer.b@example.test` | Blair Demo | Second volunteer for waiting-list demonstrations |
| `arts.organizer@example.test` | Avery Arts | Organizer — Harbour Arts Society |
| `garden.organizer@example.test` | Gale Garden | Organizer — Campus Garden Society |

A fresh seeded database contains **2 societies, 8 users (6 volunteers and 2 organizers), 10 activities, 26 shifts and 38 registrations**. The supporting volunteers populate example rosters. The next Saturday's **Community Art Fair** and **Campus Garden Day** initially have no registrations, so the walkthrough below starts from a known state.

Dates are calculated from the first seed run in **Asia/Hong_Kong**. The first calendar examples occur the following evening; later activities include an overnight greenhouse shift. On that first evening:

| HKT | Activity | Volunteer A | Volunteer B |
| --- | --- | --- | --- |
| 17:00–18:00 | Printmaking Open Studio / Seedling Swap | Confirmed at the print studio | Confirmed at the seedling swap |
| 19:00–20:00 | Small Press Bookbinding | Waitlisted behind Sam Ho | Can join the waiting list |
| 19:00–20:00 | Seedling Swap | Can register | Can register |
| 20:00–21:00 | Community Radio Recording | Can join the waiting list | Waitlisted behind Jordan Lau |

To add the seed to an existing installation, run:

```sh
docker compose run --rm web bin/rails db:prepare
docker compose run --rm web bin/rails db:seed
```

Seeding is repeatable: it does not reset existing passwords, activity edits, shift dates, cancellations or attendance. It does not roll old dates forward. Use a separate Compose project for a fresh dated demo, or publish new future shifts through an organizer account. A pre-existing conflicting booking takes precedence over a sample signup.

Re-running the seed can recreate deleted sample activities. Use a newly published activity when demonstrating deletion without changing the seeded walkthrough.

The seed skips the test environment, where the automated suites create their own fixtures. Production seeding requires explicit `ENABLE_DEMO_SEEDS=1`; the same flag enables the demo account chooser outside development. Use these known demo credentials only for the fictional course demonstration.

## Manual demonstration workflow

Use separate browser profiles or one normal window and one private window when testing two users simultaneously. Ordinary tabs in one profile share a login. Switch accounts with **Sign out**.

1. As **Volunteer A**, open **Community Art Fair** and register for its one-place morning shift. Confirm the booking in **My schedule**.
2. As A, try the overlapping **Campus Garden Day** shift. The request is rejected with a time-conflict message, and the original booking remains confirmed. This is an invalid-operation example for the video.
3. As **Volunteer B**, register for that same arts morning shift. It is full, so B joins the waiting list.
4. As A, cancel the confirmed registration. As B, reopen **My schedule** and verify promotion to **Confirmed**.
5. As **Arts organizer**, open **Manage activities → View registrations** for the art fair. Find B, inspect the shift/status information, then open the activity's shift roster and mark B **Present**. B can see the attendance result.
6. As **Garden organizer**, attempt to open the arts registration page. Access is denied because it belongs to another society. This is an alternative permission-restriction example for the video.
7. Publish a new activity with a future first shift and capacity of one. Confirm that a volunteer can discover it. Further shifts can be added from the activity page.

For a 2–3 minute video, prioritize publication, volunteer booking, the conflict rejection, waiting-list promotion and organizer attendance. Show the two roles and societies, and display the final deployed URL and submitted commit identity. The instructions above are a script outline, not evidence that a video has been recorded.

### Calendar behavior

**My registrations** includes confirmed and waitlisted registrations, including past dates. **Available to join** shows upcoming shifts that fit around the viewer's confirmed bookings; full shifts are labelled **Waitlist only**. Registering or cancelling reloads the calendar data. Activity details provide a return arrow to the selected day.

Use the previous/next month controls or **Today** to navigate. When a day has keyboard focus, arrow keys move by day/week and Home/End move within its week. On a phone, selecting a day opens the agenda below the grid; the arrow labelled **Back to month** restores focus to that date. Overnight shifts appear on each Hong Kong calendar day they overlap, with an ending midnight excluded from the following day.

## Domain rules and limitations

- A society owns activities, and an activity owns shifts. Memberships grant organizer access to a specific society. Public signup creates a volunteer and cannot grant organizer permissions.
- A volunteer cannot hold overlapping confirmed shifts across societies. Adjacent shifts are permitted. Full shifts create a FIFO waiting list; cancellation and capacity increases promote eligible applicants in queue order. Applicants with new conflicts are skipped until eligible again.
- Capacity cannot be reduced below the confirmed count. Shift times can be changed only while there are no active registrations. Only the owning society's organizer may read its rosters or change confirmed participants' attendance.
- One InnoDB locking row serializes booking, capacity and activity deletion mutations. This favors correctness for a course-sized service over high write throughput; it is not a production-scale scheduling architecture.
- The application uses refresh-on-action data loading, not live push updates. Another user's changes become visible when a view is reopened or refreshed.
- There is no CUHK SSO, email verification, password reset, notification delivery or administrative society/organizer onboarding interface. Demo organizer memberships are provisioned by the seed.
- There is no configurable booking/cancellation deadline policy or server-side start-time cutoff. The calendar filters future opportunities, but the activity/API workflow should not be treated as a production booking-deadline system.
- The supplied Compose setup is for local development. The public course demonstration is hosted on Railway; the group must keep it available through grading and submit the demonstration video separately. Production requires persistent MySQL storage, HTTPS, an application secret and explicit host configuration; known demo credentials must remain confined to the course demonstration.

## Automated tests, coverage and CI

Run the backend suite from the repository root:

```sh
docker compose run --rm web bin/check
```

`bin/check` sets `RAILS_ENV=test` and `COVERAGE=1`, prepares `volunteer_test`, runs RSpec and then runs the Cucumber HTTP scenarios. The suites use the actual MySQL server; concurrency examples use independent connections. They do not use the development demo records. SimpleCov merges application Ruby line coverage into **`coverage/index.html`** and writes the numeric summary to **`coverage/.last_run.json`**. The report covers `app/**/*.rb`, not JavaScript, templates, migrations or seed code.

To reproduce the BDD scenarios with verbose steps:

```sh
docker compose run --rm -e RAILS_ENV=test web bundle exec cucumber --strict --format pretty
```

For browser regression tests:

```sh
npm --prefix test/browser ci
npm --prefix test/browser test
```

The Playwright runner creates its own two organizers and volunteer accounts, starts an isolated Compose project on `127.0.0.1:3101`, and removes that temporary test stack on exit. Its MySQL data is held in temporary storage; the normal port-3100 database is preserved. It covers authentication, publishing, activity editing, capacity, registration search, FIFO promotion, conflicting bookings, attendance, society isolation, mobile layout and Hong Kong calendar boundaries. Activity deletion checks include Cancel/Escape, focus restoration, a recoverable server error, mobile confirmation, both deletion entry points and removal from volunteer schedules.

The calendar journey also observes actual network requests: discovery, management and publishing must request the society list, while volunteer details, schedules and calendars must not. It exercises this behavior through booking/cancellation refreshes, month changes and a page reload.

### Verification record

Verification took place on **11 December 2026 (HKT)**. A fresh local clone passed startup, demo repeatability and HTTP smoke checks. After the reviewed cleanup, the same isolated clone passed the full backend and browser suites again. The later Railway hostname change was checked with inline requests without adding a test file. The activity-deletion feature was then checked locally with the full backend suite and both browser journeys; deletion cases were added to existing test files. The initial clone/seed results below describe the earlier clean installation, while the test totals describe the activity-deletion version. Use the final reviewed and published HEAD for submission.

| Check | Observed result |
| --- | --- |
| Initial fresh clone and startup | Cloned the local candidate into a new directory with no copied `.env`, project dependency directory or existing database. With Docker running, `bin/setup` created the credentials and database, seeded the demo and reached a healthy web service on port 3102 in a separate Compose project. |
| Initial demo data and repeatability | 2 societies, 8 users, 10 activities, 26 future shifts and 38 registrations. Re-running the seed preserved every existing user, society, membership, activity, shift and registration row. |
| Initial HTTP smoke check | Portal assets loaded; all four main demo accounts signed in; both volunteer calendars showed confirmed, waitlisted, open and waitlist-only states; each organizer could read its own roster and received HTTP 403 for the other society. Missing CSRF tokens and wrong passwords were rejected. |
| RSpec | **40 examples, 0 failures**, including six seed examples and deletion checks for permissions, CSRF, cascading cleanup, FIFO promotion and stale requests. |
| Cucumber | **2 scenarios and 15 steps passed**. |
| Application Ruby coverage | **96.79% (392/405 relevant lines)** for the activity-deletion version. The host configuration is outside this application-only coverage scope. This is not frontend or whole-repository coverage. |
| Browser | **2/2 Playwright journeys passed** using Chrome 158 and Playwright 1.62.1, including desktop/mobile flows, calendar behavior, publication, permissions, bookings, FIFO promotion, attendance and activity deletion. |
| Society-list requests | The browser regression observed requests on discovery, management and publishing, with none on the exercised volunteer detail, schedule or calendar routes, including booking refreshes, month changes and reloading. |
| Browser Compose configuration | The complete merged configuration is identical after removing the duplicate health-check command from the test override; the base health check and test-specific timings are retained. |

The existing development instance on port 3100 was preserved. The browser suite used its disposable port-3101 database and cleaned up its containers afterward. These are local results. GitHub Actions independently checks published commits; select the run matching the submitted SHA through the submission record above.

[The Backend workflow](.github/workflows/backend.yml) runs `bin/check` on pushes and pull requests and uploads `backend-coverage` after a successful run. Browser tests are a separate local command and are not currently part of that GitHub workflow. For submission, use a successful run whose head SHA matches the exact submitted commit and retain its accessible run URL.

### One TDD/BDD iteration

The booking regression is captured in `spec/services/booking_spec.rb`, example **“promotes an eligible waiting volunteer when cancelling a conflict on another shift”**:

1. **Red:** Ben waited for shift A while holding an overlapping confirmed shift B. When A became vacant he correctly remained waitlisted, but cancelling B failed to promote him to A. The expectation was `confirmed`; the implementation returned `waitlisted`.
2. **Green:** `Booking.cancel!` was changed to revisit the volunteer's other waiting lists after releasing a confirmed time slot. Promotion runs inside the same transaction and rechecks conflicts.
3. **Regression protection:** The focused example and the complete suite passed. FIFO ordering remains covered by separate examples, including applicants who leave and rejoin the queue.

Run the focused example with:

```sh
docker compose run --rm -e RAILS_ENV=test web bundle exec rspec spec/services/booking_spec.rb --example 'promotes an eligible waiting volunteer when cancelling a conflict on another shift'
```

`features/shift_coordination.feature` exercises two end-to-end HTTP scenarios: last-place booking with promotion and society-restricted attendance, and rejection of a cross-society double booking.

## HTTP API

The website and API share a Rails cookie session. Obtain a CSRF token from `GET /api/session`, retain the session cookie, and include `X-CSRF-Token` with JSON writes. Refresh the token after signup/login because those operations rotate the session. Business endpoints require authentication; API reads do not change bookings.

| Method and path | Purpose |
| --- | --- |
| `GET /api` | API discovery; `/` also serves discovery when JSON is explicitly requested |
| `GET /api/session` | Current user/memberships or null, plus a CSRF token |
| `POST /api/signup` | Create a volunteer and start a session |
| `POST /api/session`, `DELETE /api/session` | Sign in / sign out |
| `GET /api/societies` | List societies |
| `GET /api/activities` | Discover activities; optional `society_id` and HKT `date=YYYY-MM-DD` |
| `GET /api/activities/:id` | Activity details and shifts |
| `POST /api/activities` | Organizer creates an activity; optional `initial_shift` publishes both atomically |
| `PATCH /api/activities/:id` | Organizer updates title/description |
| `DELETE /api/activities/:id` | Owning organizer permanently deletes the activity, its shifts and all registrations/attendance; affected waiting lists are reconsidered |
| `POST /api/activities/:id/shifts` | Organizer adds a shift |
| `PATCH /api/shifts/:id` | Organizer updates times/capacity |
| `POST /api/shifts/:id/registration`, `DELETE /api/shifts/:id/registration` | Register/waitlist or cancel |
| `GET /api/me/registrations`, `GET /api/me/schedule` | Personal registration history / confirmed schedule |
| `GET /api/me/calendar?month=YYYY-MM` | Personal registrations and eligible opportunities for an HKT month |
| `GET /api/activities/:id/registrations` | Owning organizer's activity-wide roster with user/shift details and queue positions |
| `GET /api/shifts/:id/registrations` | Owning organizer's shift roster |
| `PATCH /api/registrations/:id/attendance` | Mark a confirmed participant `unmarked`, `present` or `absent` |

Writes accept `Content-Type: application/json`. Times use ISO 8601, for example `2026-12-20T09:00:00+08:00`. Requests may use a flat JSON object or a resource wrapper. Business conflicts return HTTP 409, missing authentication returns 401, unauthorized society access returns 403, and validation failures return 422.

## Reuse, references and AI declaration

- **Dependencies and boilerplate:** Ruby on Rails/Active Record, MySQL, mysql2, bcrypt and Puma supply the application infrastructure. RSpec, Cucumber, Rack::Test, SimpleCov and Playwright supply testing tools. GitHub Actions uses `actions/checkout` and `actions/upload-artifact`. Standard Rails configuration, generated database schema and tool configuration patterns are used; exact installed versions are recorded in the lockfiles.
- **Design reference:** The interface was informed by the group owner's UOption Fly Pass Hackathon project, supplied as a visual reference and adapted to Shiftboard's blue palette and volunteer-coordination workflows. This is a visual-design reference, not a supplied course starter implementation.
- **AI assistance:** OpenAI Codex assisted with architecture, implementation, debugging, tests, interface changes and English documentation. The group is responsible for reviewing the code, verifying behavior and complying with the course's AI policy.
- **Course/common baseline:** The repository began with a README containing only the project title. Group 27 reports that it used no course-provided starter code or common codebase from an earlier student group and did not exchange application source code with another project group. Third-party dependencies, framework boilerplate, the visual reference and AI assistance are disclosed separately above.
