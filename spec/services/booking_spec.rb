require_relative "../rails_helper"

RSpec.describe Booking, type: :model do
  let(:society) { create_society }
  let(:activity) { create_activity(society) }
  let(:shift) { create_shift(activity) }
  let(:alice) { create_user("Alice") }
  let(:ben) { create_user("Ben") }
  let(:cara) { create_user("Cara") }

  def register(user, target = shift)
    described_class.register!(user: user, shift: target)
  end

  def cancel(user, target = shift)
    described_class.cancel!(user: user, shift: target)
  end

  it "confirms the first volunteer and waitlists later applicants in FIFO order" do
    register(alice)
    first = register(ben)
    second = register(cara)
    expect([first.status, second.status]).to eq(%w[waitlisted waitlisted])

    expect(cancel(alice).status).to eq("cancelled")
    expect(first.reload.status).to eq("confirmed")
    expect(second.reload.status).to eq("waitlisted")
  end

  it "rejects overlapping confirmed shifts across societies but permits back-to-back shifts" do
    register(alice)
    other = create_activity(create_society)
    overlap = create_shift(other, starts_at: shift.starts_at + 30.minutes)
    adjacent = create_shift(other, starts_at: shift.ends_at)

    expect { register(alice, overlap) }.to raise_error(Booking::Conflict)
    expect(Registration.where(user: alice, shift: overlap)).to be_empty
    expect(register(alice, adjacent).status).to eq("confirmed")
  end

  it "rechecks eligibility on promotion and skips a now-conflicting first applicant" do
    register(alice)
    first = register(ben)
    second = register(cara)
    other = create_shift(create_activity(create_society), starts_at: shift.starts_at)
    register(ben, other)

    cancel(alice)
    expect(first.reload.status).not_to eq("confirmed")
    expect(second.reload.status).to eq("confirmed")
  end

  it "promotes an eligible waiting volunteer when cancelling a conflict on another shift" do
    register(alice)
    candidate = register(ben)
    conflicting = create_shift(create_activity(create_society), starts_at: shift.starts_at)
    register(ben, conflicting)
    cancel(alice)
    expect(candidate.reload.status).to eq("waitlisted")

    cancel(ben, conflicting)
    expect(candidate.reload.status).to eq("confirmed")
  end

  it "revisits other activities' queues in signup order when deleting conflicting confirmed bookings" do
    register(alice)
    first = register(ben)
    second = register(cara)
    later_queue = create_shift(create_activity(create_society), starts_at: shift.starts_at)
    register(create_user, later_queue)
    later_first = register(ben, later_queue)
    later_second = register(cara, later_queue)
    conflicting_activity = create_activity(create_society)
    conflicting = create_shift(conflicting_activity, starts_at: shift.starts_at, capacity: 2)
    register(ben, conflicting)
    register(cara, conflicting)
    cancel(alice)
    holder = later_queue.registrations.confirmed.first.user
    cancel(holder, later_queue)
    expect([first.reload.status, second.reload.status, later_first.reload.status, later_second.reload.status])
      .to eq(%w[waitlisted waitlisted waitlisted waitlisted])

    ActivityDeletion.call!(activity: conflicting_activity)

    expect([first.reload.status, second.reload.status]).to eq(%w[confirmed waitlisted])
    expect([later_first.reload.status, later_second.reload.status]).to eq(%w[waitlisted confirmed])
    expect([first.queued_at, later_second.queued_at]).to eq([nil, nil])
    expect(Registration.where(shift_id: conflicting.id)).to be_empty
  end

  it "rejects stale booking, capacity and attendance requests after their activity is deleted" do
    registration = register(alice)
    organizer = create_user("Organizer")
    make_organizer(organizer, society)

    ActivityDeletion.call!(activity: activity)

    expect { register(ben) }.to raise_error(ActiveRecord::RecordNotFound)
    expect { cancel(alice) }.to raise_error(ActiveRecord::RecordNotFound)
    expect { ShiftManagement.update!(shift: shift, attributes: {capacity: 3}) }
      .to raise_error(ActiveRecord::RecordNotFound)
    expect { Attendance.mark!(organizer: organizer, registration: registration, attendance: "present") }
      .to raise_error(ActiveRecord::RecordNotFound)
    expect(Registration.where(shift_id: shift.id)).to be_empty
  end

  it "keeps repeat requests idempotent and places a returning volunteer at the back" do
    confirmed = register(alice)
    first = register(ben)
    second = register(cara)
    expect(register(alice).id).to eq(confirmed.id)
    expect(register(ben).id).to eq(first.id)
    expect(cancel(ben).status).to eq("cancelled")
    expect(cancel(ben).status).to eq("cancelled")
    register(ben)

    cancel(alice)
    expect(second.reload.status).to eq("confirmed")
    expect(first.reload.status).to eq("waitlisted")
    expect(Registration.where(shift: shift, user: ben).count).to eq(1)
  end

  it "rejects a cancellation when the volunteer has never booked the shift" do
    expect { cancel(alice) }.to raise_error(Booking::Conflict)
  end
end
