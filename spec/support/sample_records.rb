module SampleRecords
  TEST_PASSWORD = SecureRandom.hex(16).freeze

  def create_user(name = "Volunteer")
    User.create!(name: name, email: "#{SecureRandom.hex(8)}@example.test", password: TEST_PASSWORD)
  end

  def create_society(name = "Campus Helpers")
    Society.create!(name: "#{name} #{SecureRandom.hex(4)}")
  end

  def create_activity(society, title = "Campus outreach")
    Activity.create!(society: society, title: title, description: "A fictional volunteer activity.")
  end

  def create_shift(activity, starts_at: 3.days.from_now.beginning_of_hour, ends_at: nil, capacity: 1)
    Shift.create!(activity: activity, starts_at: starts_at, ends_at: ends_at || starts_at + 1.hour, capacity: capacity)
  end

  def make_organizer(user, society)
    Membership.create!(user: user, society: society, role: "organizer")
  end
end
