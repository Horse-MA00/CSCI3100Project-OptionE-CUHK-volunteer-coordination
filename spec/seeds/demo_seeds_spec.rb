require_relative "../rails_helper"
require "stringio"

RSpec.describe "Demo seeds", type: :model do
  include ActiveSupport::Testing::TimeHelpers

  around do |example|
    travel_to(Time.zone.local(2030, 1, 4, 12)) { example.run }
  end

  def seed_demo(environment: "development", enabled: false)
    previous_stdout = $stdout
    $stdout = StringIO.new
    RSpec::Mocks.with_temporary_scope do
      # The connection remains the isolated test database; only the seed guard changes.
      allow(Rails).to receive(:env).and_return(ActiveSupport::EnvironmentInquirer.new(environment))
      allow(ENV).to receive(:[]).and_call_original
      allow(ENV).to receive(:[]).with("ENABLE_DEMO_SEEDS").and_return(enabled ? "1" : nil)
      load Rails.root.join("db/seeds.rb")
    end
  ensure
    $stdout = previous_stdout
  end

  def database_rows
    [User, Society, Membership, Activity, Shift, Registration].to_h do |model|
      [model.name, model.order(:id).map(&:attributes)]
    end
  end

  it "creates future shifts, usable accounts for both roles and populated rosters in two societies" do
    seed_demo

    expect([Society.count, User.count, Membership.count, Activity.count, Shift.count, Registration.count])
      .to eq([2, 8, 2, 10, 26, 38])
    expect(Society.order(:name).pluck(:name)).to eq(["Campus Garden Society", "Harbour Arts Society"])
    expect(User.all).to all(satisfy { |user| user.authenticate("VolunteerDemo27!") })
    expect(Membership.pluck(:role)).to eq(%w[organizer organizer])
    expect(Shift.minimum(:starts_at)).to be > Time.current
    expect(Registration.distinct.pluck(:status)).to contain_exactly("confirmed", "waitlisted")

    User.find_each do |user|
      shifts = Shift.joins(:registrations).where(registrations: { user_id: user.id, status: "confirmed" })
                    .order(:starts_at).to_a
      shifts.each_cons(2) { |first, second| expect(first.ends_at).to be <= second.starts_at }
    end
    Shift.find_each { |shift| expect(shift.registrations.confirmed.count).to be <= shift.capacity }
  end

  it "preserves user edits, rescheduled shifts, cancellations and attendance when rerun later" do
    seed_demo
    volunteer = User.find_by!(email: "volunteer.a@example.test")
    volunteer.update!(name: "Updated volunteer", password: "UpdatedDemoPassword27!")
    activity = Activity.find_by!(title: "Community Art Fair")
    activity.update!(title: "Renamed art fair", description: "An organizer's revised description.")
    shift = activity.shifts.order(:starts_at).first
    ShiftManagement.update!(shift: shift, attributes: {
      starts_at: shift.starts_at + 2.days, ends_at: shift.ends_at + 2.days, capacity: 4
    })
    printmaking = Activity.find_by!(demo_key: "printmaking")
    printmaking.update!(title: "Edited printmaking activity")
    registration = volunteer.registrations.confirmed.joins(:shift).order("shifts.starts_at").first!
    Booking.cancel!(user: volunteer, shift: registration.shift)
    attended = Registration.confirmed.joins(shift: :activity).where(activities: { society_id: activity.society_id }).first!
    organizer = User.find_by!(email: "arts.organizer@example.test")
    Attendance.mark!(organizer: organizer, registration: attended, attendance: "present")
    original_rows = database_rows

    travel 21.days
    seed_demo

    expect(database_rows).to eq(original_rows)
    expect(volunteer.reload.authenticate("UpdatedDemoPassword27!")).to eq(volunteer)
  end

  it "keeps an existing conflicting booking instead of replacing it with a demo signup" do
    volunteer = User.create!(name: "Existing volunteer", email: "volunteer.a@example.test", password: "ExistingPassword27!")
    activity = create_activity(create_society)
    tomorrow = Date.current.next_day
    starts_at = Time.zone.local(tomorrow.year, tomorrow.month, tomorrow.day, 17)
    existing_shift = create_shift(activity, starts_at: starts_at, ends_at: starts_at + 1.hour)
    registration = Booking.register!(user: volunteer, shift: existing_shift)
    original_registration = registration.attributes

    seed_demo

    printmaking = Activity.find_by!(demo_key: "printmaking").shifts.find_by!(starts_at: starts_at)
    expect(registration.reload.attributes).to eq(original_registration)
    expect(Registration.where(user: volunteer, shift: printmaking)).to be_empty
    expect(volunteer.reload.authenticate("ExistingPassword27!")).to eq(volunteer)
  end

  it "does not add demo data during test database preparation" do
    expect { seed_demo(environment: "test", enabled: true) }.not_to change { database_rows }
  end

  it "requires explicit opt-in before changing a production database" do
    original_rows = database_rows
    expect do
      expect { seed_demo(environment: "production") }.to raise_error(SystemExit)
    end.to output(/Set ENABLE_DEMO_SEEDS=1/).to_stderr
    expect(database_rows).to eq(original_rows)
  end

  it "supports the explicitly enabled course demonstration deployment" do
    seed_demo(environment: "production", enabled: true)

    expect([Society.count, User.count, Activity.count, Shift.count, Registration.count]).to eq([2, 8, 10, 26, 38])
  end
end
