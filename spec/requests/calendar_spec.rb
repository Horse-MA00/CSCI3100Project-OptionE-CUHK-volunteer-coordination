require_relative "../rails_helper"

RSpec.describe "Personal volunteer calendar", type: :request do
  include ActiveSupport::Testing::TimeHelpers

  let(:viewer) { create_user("Viewer") }
  let(:other) { create_user("Another volunteer") }
  let(:activity) { create_activity(create_society("Art")) }
  let(:elsewhere) { create_activity(create_society("Garden")) }

  around { |example| travel_to(Time.zone.local(2027, 6, 15, 12)) { example.run } }

  def sign_in
    post "/api/session", params: {email: viewer.email, password: SampleRecords::TEST_PASSWORD}, as: :json
    expect(response).to have_http_status(:ok)
  end

  def register(user, shift, status)
    shift.registrations.create!(user: user, status: status, queued_at: status == "waitlisted" ? Time.current : nil)
  end

  def calendar(month)
    get "/api/me/calendar", params: {month: month}
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.fetch("month")).to eq(month)
    response.parsed_body.fetch("shifts")
  end

  it "requires a session and a valid month" do
    get "/api/me/calendar", params: {month: "2027-06"}
    expect(response).to have_http_status(:unauthorized)
    sign_in
    [nil, "2027-6", "2027-00", "2027-13", "2027-06-01", ["2027-06"]].each do |invalid|
      get "/api/me/calendar", params: {month: invalid}
      expect(response).to have_http_status(:bad_request)
    end
  end

  it "combines own active signups and future opportunities exactly once, with seat counts and no contact details" do
    sign_in
    past = create_shift(activity, starts_at: 2.days.ago)
    present_waitlist = create_shift(elsewhere, starts_at: 10.minutes.ago)
    register(viewer, past, "confirmed")
    register(other, present_waitlist, "confirmed")
    register(viewer, present_waitlist, "waitlisted")
    create_shift(activity, starts_at: 1.day.ago)
    create_shift(activity, starts_at: Time.current)
    create_shift(activity, starts_at: 5.minutes.ago)

    full = create_shift(elsewhere, starts_at: 1.day.from_now)
    register(other, full, "confirmed")
    reopened = create_shift(activity, starts_at: full.ends_at, capacity: 3)
    register(viewer, reopened, "cancelled")
    register(other, reopened, "confirmed")
    mine = create_shift(elsewhere, starts_at: 2.days.from_now, capacity: 2)
    register(viewer, mine, "confirmed")
    rows = calendar("2027-06")
    expect(rows.map { |row| row.values_at("id", "calendar_status", "available_places") }).to eq([
      [past.id, "confirmed", 0], [present_waitlist.id, "waitlisted", 0], [full.id, "waitlist_only", 0],
      [reopened.id, "open", 2], [mine.id, "confirmed", 1]
    ])
    expect(rows.last).to eq({
      "id" => mine.id, "starts_at" => mine.starts_at.as_json, "ends_at" => mine.ends_at.as_json,
      "activity" => {"id" => elsewhere.id, "title" => elsewhere.title},
      "society" => {"id" => elsewhere.society_id, "name" => elsewhere.society.name},
      "available_places" => 1, "calendar_status" => "confirmed"
    })
  end

  it "uses half-open Hong Kong month boundaries and checks conflicts beyond both edges of the month" do
    sign_in
    july = Time.zone.local(2027, 7, 1)
    august = july.next_month
    register(viewer, create_shift(activity, starts_at: july - 2.hours, ends_at: july), "confirmed")
    register(viewer, create_shift(activity, starts_at: august + 30.minutes), "confirmed")
    blocked_at_start = create_shift(elsewhere, starts_at: july - 1.hour, ends_at: july + 1.hour)
    blocked_at_end = create_shift(elsewhere, starts_at: august - 1.hour, ends_at: august + 1.hour)
    create_shift(elsewhere, starts_at: july - 1.hour, ends_at: july)
    create_shift(elsewhere, starts_at: august)
    adjacent_start = create_shift(elsewhere, starts_at: july)
    adjacent_end = create_shift(elsewhere, starts_at: august - 1.hour, ends_at: august + 30.minutes)
    expect(calendar("2027-07").pluck("id")).to eq([adjacent_start.id, adjacent_end.id])

    # Already waitlisted shifts stay visible even when another booking later made them ineligible.
    register(viewer, blocked_at_start, "waitlisted")
    register(viewer, blocked_at_end, "waitlisted")
    expect(calendar("2027-07").select { |row| row["calendar_status"] == "waitlisted" }.pluck("id"))
      .to eq([blocked_at_start.id, blocked_at_end.id])
  end
end
