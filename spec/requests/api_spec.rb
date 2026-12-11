require_relative "../rails_helper"

RSpec.describe "Volunteer coordination API", type: :request do
  let(:volunteer) { create_user }
  let(:organizer) { create_user("Organizer") }
  let(:society) { create_society("Science") }
  let(:other_society) { create_society("Music") }
  let(:activity) { create_activity(society) }

  def json
    response.parsed_body
  end

  def sign_in(user)
    post "/api/session", params: {email: user.email, password: SampleRecords::TEST_PASSWORD}, as: :json
    expect(response).to have_http_status(:ok)
  end

  it "registers a volunteer without accepting role or society privilege fields" do
    post "/api/signup", params: {email: "new@example.test", password: SampleRecords::TEST_PASSWORD,
      name: "New", role: "organizer", society_id: society.id}, as: :json
    expect(response).to have_http_status(:created)
    expect(json.fetch("user").fetch("email")).to eq("new@example.test")
    expect(json.to_s).not_to include("password_digest")

    post "/api/activities", params: {society_id: society.id, title: "Unauthorized", description: "Attempted create"}, as: :json
    expect(response).to have_http_status(:forbidden)
  end

  it "reports invalid signups and rejects incorrect credentials" do
    post "/api/signup", params: {name: "", email: "broken", password: "a"}, as: :json
    expect(response.status).to eq(422)
    post "/api/session", params: {email: volunteer.email, password: "wrong-password"}, as: :json
    expect(response).to have_http_status(:unauthorized)
    get "/api/me/registrations"
    expect(response).to have_http_status(:unauthorized)
  end

  it "keeps registration data behind a session and revokes access on logout" do
    get "/api/session"
    expect(response).to have_http_status(:ok)
    expect(json.fetch("csrf_token")).to be_present
    get "/api/activities"
    expect(response).to have_http_status(:unauthorized)

    sign_in(volunteer)
    get "/api/me/registrations"
    expect(json.fetch("registrations")).to be_empty
    delete "/api/session", as: :json
    expect(response).to have_http_status(:ok)
    get "/api/me/schedule"
    expect(response).to have_http_status(:unauthorized)
  end

  it "requires the session CSRF token for state-changing browser requests" do
    original = ApplicationController.allow_forgery_protection
    ApplicationController.allow_forgery_protection = true
    begin
      get "/api/session"
      token = json.fetch("csrf_token")
      credentials = {email: volunteer.email, password: SampleRecords::TEST_PASSWORD}
      post "/api/session", params: credentials, as: :json
      expect(response.status).to eq(422)
      post "/api/session", params: credentials, headers: {"X-CSRF-Token" => token}, as: :json
      expect(response).to have_http_status(:ok)
      fresh = json.fetch("csrf_token")
      delete "/api/session", headers: {"X-CSRF-Token" => token}, as: :json
      expect(response.status).to eq(422)
      delete "/api/session", headers: {"X-CSRF-Token" => fresh}, as: :json
      expect(response).to have_http_status(:ok)
    ensure
      ApplicationController.allow_forgery_protection = original
    end
  end

  it "filters activities by society and shift date and orders recent activities first" do
    sign_in(volunteer)
    earlier = create_activity(society, "Earlier")
    later = create_activity(society, "Later")
    other = create_activity(other_society)
    date = 4.days.from_now.beginning_of_day + 9.hours
    create_shift(earlier, starts_at: date)
    create_shift(later, starts_at: date + 1.hour)
    create_shift(other, starts_at: date)
    create_shift(create_activity(society), starts_at: date + 1.day)

    get "/api/activities", params: {society_id: society.id, date: date.to_date.iso8601}
    expect(json.fetch("activities").pluck("id")).to eq([later.id, earlier.id])
    get "/api/activities", params: {date: "not-a-date"}
    expect(response.status).to be_between(400, 422)
    get "/api/societies"
    expect(json.fetch("societies").pluck("id")).to include(society.id, other_society.id)
    get "/api/activities/#{earlier.id}"
    expect(json.fetch("activity").fetch("shifts").size).to eq(1)
  end

  it "limits edits to the organizer's society, including direct requests" do
    make_organizer(organizer, society)
    sign_in(organizer)
    foreign = create_activity(other_society)
    foreign_shift = create_shift(foreign)
    patch "/api/activities/#{foreign.id}", params: {title: "Changed"}, as: :json
    expect(response).to have_http_status(:forbidden)
    expect(foreign.reload.title).not_to eq("Changed")
    patch "/api/shifts/#{foreign_shift.id}", params: {capacity: 3}, as: :json
    expect(response).to have_http_status(:forbidden)
    expect(foreign_shift.reload.capacity).to eq(1)

    patch "/api/activities/#{activity.id}", params: {title: "Welcome desk"}, as: :json
    expect(response).to have_http_status(:ok)
    expect(activity.reload.title).to eq("Welcome desk")
    patch "/api/activities/#{activity.id}", params: {title: ""}, as: :json
    expect(response.status).to eq(422)
  end

  it "protects activity deletion from guests, volunteers, ordinary members and other societies' organizers" do
    shift = create_shift(activity)
    registration = Booking.register!(user: volunteer, shift: shift)
    path = "/api/activities/#{activity.id}"
    delete path, as: :json
    expect(response).to have_http_status(:unauthorized)

    sign_in(volunteer)
    delete path, as: :json
    expect(response).to have_http_status(:forbidden)
    Membership.create!(user: volunteer, society: society, role: "member")
    delete path, as: :json
    expect(response).to have_http_status(:forbidden)

    make_organizer(organizer, other_society)
    Membership.create!(user: organizer, society: society, role: "member")
    sign_in(organizer)
    delete path, params: {society_id: other_society.id}, as: :json
    expect(response).to have_http_status(:forbidden)
    expect(activity.reload).to be_present
    expect(shift.reload).to be_present
    expect(registration.reload.status).to eq("confirmed")
  end

  it "lets an organizer delete an activity with all its shifts, registrations and attendance" do
    make_organizer(organizer, society)
    sign_in(organizer)
    early = create_shift(activity)
    late = create_shift(activity, starts_at: early.ends_at)
    confirmed = Booking.register!(user: volunteer, shift: early)
    Attendance.mark!(organizer: organizer, registration: confirmed, attendance: "present")
    Booking.register!(user: create_user, shift: early)
    cancelled = Booking.register!(user: create_user, shift: late)
    Booking.cancel!(user: cancelled.user, shift: late)
    Booking.register!(user: volunteer, shift: late)
    other = create_activity(society, "Keep this activity")
    other_shift = create_shift(other, starts_at: late.ends_at)
    other_registration = Booking.register!(user: volunteer, shift: other_shift)
    foreign = create_activity(other_society)
    user_count = User.count
    membership_count = Membership.count

    expect {
      delete "/api/activities/#{activity.id}", as: :json
    }.to change(Activity, :count).by(-1)
      .and change(Shift, :count).by(-2)
      .and change(Registration, :count).by(-4)
    expect(response).to have_http_status(:ok)
    expect(json).to eq("message" => "Activity deleted.")
    expect(Activity.where(id: [other.id, foreign.id]).count).to eq(2)
    expect(other_registration.reload.status).to eq("confirmed")
    expect([User.count, Membership.count]).to eq([user_count, membership_count])

    delete "/api/activities/#{activity.id}", as: :json
    expect(response).to have_http_status(:not_found)
  end

  it "requires a valid session CSRF token before deleting an activity" do
    make_organizer(organizer, society)
    original = ApplicationController.allow_forgery_protection
    ApplicationController.allow_forgery_protection = true
    begin
      get "/api/session"
      token = json.fetch("csrf_token")
      post "/api/session", params: {email: organizer.email, password: SampleRecords::TEST_PASSWORD},
        headers: {"X-CSRF-Token" => token}, as: :json
      expect(response).to have_http_status(:ok)
      fresh = json.fetch("csrf_token")
      path = "/api/activities/#{activity.id}"

      delete path, as: :json
      expect(response.status).to eq(422)
      expect(Activity.exists?(activity.id)).to be(true)
      delete path, headers: {"X-CSRF-Token" => fresh}, as: :json
      expect(response).to have_http_status(:ok)
      expect(Activity.exists?(activity.id)).to be(false)
    ensure
      ApplicationController.allow_forgery_protection = original
    end
  end

  it "finds overnight shifts on both Hong Kong days and excludes the day a shift ends at midnight" do
    sign_in(volunteer)
    midnight = Time.zone.local(2027, 2, 10)
    overnight = create_activity(society, "Overnight")
    boundary = create_activity(society, "Evening")
    create_shift(overnight, starts_at: midnight - 1.hour, ends_at: midnight + 1.hour)
    create_shift(boundary, starts_at: midnight - 2.hours, ends_at: midnight)

    get "/api/activities", params: {society_id: society.id, date: "2027-02-09"}
    expect(json.fetch("activities").pluck("id")).to contain_exactly(overnight.id, boundary.id)
    get "/api/activities", params: {society_id: society.id, date: "2027-02-10"}
    expect(json.fetch("activities").pluck("id")).to contain_exactly(overnight.id)
  end

  it "rejects attendance for unconfirmed volunteers and unknown attendance values" do
    make_organizer(organizer, society)
    sign_in(organizer)
    shift = create_shift(activity)
    confirmed = Booking.register!(user: create_user, shift: shift)
    waiting = Booking.register!(user: volunteer, shift: shift)
    patch "/api/registrations/#{waiting.id}/attendance", params: {attendance: "present"}, as: :json
    expect(response).to have_http_status(:conflict)
    patch "/api/registrations/#{confirmed.id}/attendance", params: {attendance: "maybe"}, as: :json
    expect(response.status).to eq(422)
    expect([waiting.reload.attendance, confirmed.reload.attendance]).to eq(%w[unmarked unmarked])
  end

  it "validates shift intervals and capacities and permits an authorized edit" do
    make_organizer(organizer, society)
    sign_in(organizer)
    shift = create_shift(activity)
    patch "/api/shifts/#{shift.id}", params: {capacity: 3}, as: :json
    expect(response).to have_http_status(:ok)
    expect(shift.reload.capacity).to eq(3)
    patch "/api/shifts/#{shift.id}", params: {capacity: -1}, as: :json
    expect(response.status).to be_between(400, 422)
    post "/api/activities/#{activity.id}/shifts",
      params: {capacity: 1, starts_at: shift.ends_at.iso8601, ends_at: shift.starts_at.iso8601}, as: :json
    expect(response.status).to eq(422)
    get "/api/activities/999999999"
    expect(response).to have_http_status(:not_found)
  end

  it "rejects an ordinary volunteer's roster access and keeps their schedule private" do
    shift = create_shift(activity)
    Booking.register!(user: create_user, shift: shift)
    sign_in(volunteer)
    get "/api/shifts/#{shift.id}/registrations"
    expect(response).to have_http_status(:forbidden)
    get "/api/me/registrations"
    expect(json.fetch("registrations")).to be_empty
  end

  it "lists only the selected activity's signups, ranking each shift's waiting list separately" do
    make_organizer(organizer, society)
    sign_in(organizer)
    early = create_shift(activity)
    late = create_shift(activity, starts_at: early.ends_at)
    confirmed = Booking.register!(user: volunteer, shift: early)
    Attendance.mark!(organizer: organizer, registration: confirmed, attendance: "present")
    waiting = 3.times.map { Booking.register!(user: create_user, shift: early) }
    timestamp = 1.hour.ago
    waiting.each { |entry| entry.update!(queued_at: timestamp) }
    waiting.first.update!(queued_at: timestamp + 1.minute)
    late_confirmed = Booking.register!(user: volunteer, shift: late)
    late_waiting = Booking.register!(user: waiting.first.user, shift: late)
    cancelled = Booking.register!(user: create_user, shift: late)
    Booking.cancel!(user: cancelled.user, shift: late)
    Booking.register!(user: create_user, shift: create_shift(create_activity(society)))

    get "/api/activities/#{activity.id}/registrations"
    expect(response).to have_http_status(:ok)
    entries = json.fetch("registrations").index_by { |row| row.fetch("id") }
    expect(entries.keys).to contain_exactly(confirmed.id, *waiting.map(&:id), late_confirmed.id, late_waiting.id, cancelled.id)
    expect(waiting.map { |entry| entries.fetch(entry.id).fetch("waitlist_position") }).to eq([3, 1, 2])
    expect(entries.fetch(late_waiting.id).fetch("waitlist_position")).to eq(1)
    expect(entries.fetch(cancelled.id)).to include("status" => "cancelled", "waitlist_position" => nil)
    row = entries.fetch(confirmed.id)
    expect(row).to include("status" => "confirmed", "attendance" => "present", "waitlist_position" => nil,
      "user" => {"id" => volunteer.id, "name" => volunteer.name, "email" => volunteer.email},
      "shift" => {"id" => early.id, "starts_at" => early.starts_at.as_json, "ends_at" => early.ends_at.as_json})
    expect(row.fetch("created_at")).to eq(confirmed.created_at.as_json)
    expect(row.fetch("updated_at")).to eq(confirmed.reload.updated_at.as_json)
    get "/api/activities/#{create_activity(society).id}/registrations"
    expect(json.fetch("registrations")).to be_empty
  end

  it "protects the activity roster from unauthenticated users, volunteers and organizers of other societies" do
    shift = create_shift(activity)
    Booking.register!(user: volunteer, shift: shift)
    path = "/api/activities/#{activity.id}/registrations"
    get path
    expect(response).to have_http_status(:unauthorized)
    sign_in(volunteer)
    get path
    expect(response).to have_http_status(:forbidden)
    make_organizer(organizer, other_society)
    Membership.create!(user: organizer, society: society, role: "member")
    sign_in(organizer)
    get path, params: {society_id: other_society.id}
    expect(response).to have_http_status(:forbidden)
    expect(response.body).not_to include(volunteer.email)
  end

  it "creates an activity with its initial shift and still accepts an activity alone" do
    make_organizer(organizer, society)
    sign_in(organizer)
    starts = Time.zone.local(2027, 3, 4, 10)
    fields = {society_id: society.id, title: "Open day", initial_shift: {
      starts_at: starts.iso8601, ends_at: (starts + 2.hours).iso8601, capacity: 3
    }}
    post "/api/activities", params: {activity: fields}, as: :json
    expect(response).to have_http_status(:created)
    created = json.fetch("activity")
    expect(created.fetch("shifts")).to contain_exactly(include("activity_id" => created.fetch("id"),
      "starts_at" => starts.as_json, "capacity" => 3, "available_places" => 3))

    post "/api/activities", params: {society_id: society.id, title: "Dates to follow"}, as: :json
    expect(response).to have_http_status(:created)
    expect(json.fetch("activity").fetch("shifts")).to be_empty
  end

  it "rolls back the activity when its initial shift is invalid" do
    make_organizer(organizer, society)
    sign_in(organizer)
    starts = Time.zone.local(2027, 3, 4, 10)
    fields = {society_id: society.id, title: "Invalid interval", initial_shift: {
      starts_at: starts.iso8601, ends_at: starts.iso8601, capacity: 3
    }}
    expect {
      post "/api/activities", params: fields, as: :json
    }.to change(Activity, :count).by(0).and change(Shift, :count).by(0)
    expect(response.status).to eq(422)
    expect(json.fetch("details")).to have_key("ends_at")

    expect {
      post "/api/activities", params: fields.merge(initial_shift: {}), as: :json
    }.not_to change(Activity, :count)
    expect(response).to have_http_status(:bad_request)
  end
end
