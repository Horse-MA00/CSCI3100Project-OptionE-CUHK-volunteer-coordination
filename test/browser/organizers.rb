unless Rails.env.test? && ApplicationRecord.connection_db_config.database == "volunteer_test"
  abort "Browser fixtures require the test environment and test database."
end

organizers = ApplicationRecord.transaction do
  2.times.map do
    key = SecureRandom.hex(8)
    password = SecureRandom.hex(24)
    society = Society.create!(name: "Browser test society #{key}")
    user = User.create!(name: "Organizer #{key}", email: "organizer-#{key}@example.test", password: password)
    Membership.create!(user: user, society: society, role: "organizer")
    { society: society.name, email: user.email, password: password }
  end
end

puts JSON.generate(organizers)
