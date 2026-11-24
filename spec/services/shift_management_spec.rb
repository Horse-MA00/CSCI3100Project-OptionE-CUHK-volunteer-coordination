require_relative "../rails_helper"

RSpec.describe ShiftManagement, type: :model do
  let(:shift) { create_shift(create_activity(create_society)) }

  def change_shift(**attributes)
    described_class.update!(shift: shift, attributes: attributes)
  end

  it "fills newly added places from the existing queue without exceeding capacity" do
    records = 4.times.map { Booking.register!(user: create_user, shift: shift) }
    change_shift(capacity: 3)

    expect(records.map { |record| record.reload.status }).to eq(%w[confirmed confirmed confirmed waitlisted])
    expect { change_shift(capacity: 2) }.to raise_error(Booking::Conflict)
    expect(shift.reload.capacity).to eq(3)
  end

  it "permits rescheduling empty shifts and preserves the times of active registrations" do
    later = shift.starts_at + 2.days
    change_shift(starts_at: later, ends_at: later + 1.hour)
    Booking.register!(user: create_user, shift: shift)

    expect { change_shift(ends_at: later + 2.hours) }.to raise_error(Booking::Conflict)
    expect(shift.reload.ends_at).to eq(later + 1.hour)
  end
end
