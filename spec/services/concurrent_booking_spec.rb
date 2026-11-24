require_relative "../rails_helper"
require "timeout"

RSpec.describe "Concurrent bookings on MySQL", type: :model do
  # Worker connections must see committed fixtures and each other's writes.
  self.use_transactional_tests = false

  before do
    @users = []
    @societies = []
    @activities = []
    @shifts = []
    2.times do
      @users << create_user
      @societies << create_society
      @activities << create_activity(@societies.last)
      @shifts << create_shift(@activities.last, starts_at: 4.days.from_now.beginning_of_hour)
    end
  end

  after do
    Registration.where(shift_id: @shifts.map(&:id)).delete_all
    Shift.where(id: @shifts.map(&:id)).delete_all
    Activity.where(id: @activities.map(&:id)).delete_all
    Society.where(id: @societies.map(&:id)).delete_all
    User.where(id: @users.map(&:id)).delete_all
  end

  def race(*requests)
    ready = Queue.new
    start = Queue.new
    workers = requests.map do |user, shift|
      Thread.new do
        ActiveRecord::Base.connection_pool.with_connection do
          ready << true
          start.pop
          Booking.register!(user: user, shift: shift).status
        rescue Booking::Conflict
          "conflict"
        end
      end
    end

    Timeout.timeout(20) do
      requests.size.times { ready.pop }
      requests.size.times { start << true }
      workers.map(&:value)
    end
  ensure
    workers&.each { |worker| worker.kill if worker.alive? }
    workers&.each(&:join)
  end

  it "gives the last place to exactly one of two simultaneous applicants" do
    results = race([@users.first, @shifts.first], [@users.last, @shifts.first])

    expect(results).to contain_exactly("confirmed", "waitlisted")
    expect(Registration.where(shift: @shifts.first, status: "confirmed").count).to eq(1)
  end

  it "confirms only one simultaneous overlapping booking by the same volunteer" do
    results = race([@users.first, @shifts.first], [@users.first, @shifts.last])

    expect(results).to contain_exactly("confirmed", "conflict")
    expect(Registration.where(user: @users.first, status: "confirmed").count).to eq(1)
  end
end
