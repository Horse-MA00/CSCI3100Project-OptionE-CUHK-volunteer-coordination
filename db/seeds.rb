# Seeding creates fictional, reusable accounts for the course demonstration.
return if Rails.env.test?
if Rails.env.production? && ENV["ENABLE_DEMO_SEEDS"] != "1"
  abort "Set ENABLE_DEMO_SEEDS=1 only on the course demonstration deployment."
end

# Serialize seeding with bookings so a concurrent seed or signup sees complete rosters.
BookingLock.synchronize do
  arts = Society.find_or_create_by!(name: "Harbour Arts Society")
  garden = Society.find_or_create_by!(name: "Campus Garden Society")
  volunteers = {}
  [
    ["volunteer.a", "Alex Demo", nil],
    ["volunteer.b", "Blair Demo", nil],
    ["casey.lee", "Casey Lee", nil],
    ["jordan.lau", "Jordan Lau", nil],
    ["robin.wong", "Robin Wong", nil],
    ["sam.ho", "Sam Ho", nil],
    ["arts.organizer", "Avery Arts", arts],
    ["garden.organizer", "Gale Garden", garden]
  ].each do |login, name, society|
    user = User.find_or_create_by!(email: "#{login}@example.test") do |record|
      record.name = name
      record.password = "VolunteerDemo27!"
    end
    if society
      Membership.find_or_create_by!(user: user, society: society) { |membership| membership.role = "organizer" }
    else
      volunteers[login] = user
    end
  end

  today = Date.current
  saturday = today.next_occurring(:saturday)
  morning = Time.zone.local(saturday.year, saturday.month, saturday.day, 9)
  [
    [arts, "Community Art Fair", "Welcome visitors at the arts booth.", [[0, 3, 1], [4, 7, 3]]],
    [garden, "Campus Garden Day", "Help run a fictional garden workshop.", [[1, 3, 2]]]
  ].each do |society, title, description, shifts|
    # The original two samples predate demo keys. An organizer may already have renamed them.
    next if society.activities.exists?

    activity = society.activities.create!(title: title, description: description)
    shifts.each do |start_hours, end_hours, capacity|
      activity.shifts.create!(starts_at: morning + start_hours.hours, ends_at: morning + end_hours.hours, capacity: capacity)
    end
  end

  tomorrow = today.next_day
  # Each shift specifies its Hong Kong date, start and end hours, capacity, and signup order.
  # The first evening starts after the original Saturday workshop shifts finish.
  catalog = [
    [arts, "printmaking", "Printmaking Open Studio", "Prepare ink stations, welcome visitors and help them pull their first print.", [
      [tomorrow, 17, 18, 3, %w[volunteer.a casey.lee]],
      [saturday + 1, 10, 12, 2, %w[casey.lee robin.wong volunteer.a]],
      [saturday + 8, 14, 16, 4, %w[volunteer.b sam.ho]]
    ]],
    [arts, "bookbinding", "Small Press Bookbinding", "Lay out paper and thread, then guide visitors through stitching a pocket notebook.", [
      [tomorrow, 19, 20, 1, %w[sam.ho volunteer.a]],
      [saturday + 3, 18, 20, 6, %w[casey.lee]],
      [saturday + 10, 18, 20, 4, %w[volunteer.b]]
    ]],
    [arts, "radio", "Community Radio Recording", "Set up microphones and log interviews for the student radio programme.", [
      [tomorrow, 20, 21, 1, %w[jordan.lau volunteer.b]],
      [saturday + 5, 17, 19, 3, %w[volunteer.a robin.wong]],
      [saturday + 12, 18, 20, 4, []]
    ]],
    [arts, "photo-walk", "Campus Photo Walk", "Check in walkers and help small groups follow the campus photography route.", [
      [saturday + 8, 9, 11, 4, %w[volunteer.b casey.lee]],
      [saturday + 15, 14, 16, 3, %w[volunteer.a]],
      [saturday + 22, 10, 12, 5, %w[robin.wong]]
    ]],
    [garden, "seedlings", "Seedling Swap", "Label donated seedlings and help visitors choose plants for their growing space.", [
      [tomorrow, 17, 18, 3, %w[volunteer.b robin.wong]],
      [tomorrow, 19, 20, 5, %w[casey.lee]],
      [saturday + 1, 14, 16, 4, %w[volunteer.a sam.ho]]
    ]],
    [garden, "rooftop-herbs", "Rooftop Herb Care", "Water the herb beds, trim mature plants and update the garden log.", [
      [saturday + 1, 9, 11, 3, %w[volunteer.b jordan.lau]],
      [saturday + 4, 15, 17, 4, %w[volunteer.a]],
      [saturday + 11, 15, 17, 2, %w[robin.wong sam.ho]]
    ]],
    [garden, "composting", "Composting Workshop", "Weigh food scraps and help student groups set up a working compost bin.", [
      [saturday + 2, 12, 14, 3, %w[casey.lee volunteer.a]],
      [saturday + 7, 10, 12, 2, %w[jordan.lau robin.wong volunteer.b]],
      [saturday + 14, 10, 12, 4, []]
    ]],
    [garden, "greenhouse", "Greenhouse Night Watch", "Check the greenhouse sensors and record temperature readings across midnight.", [
      [saturday + 6, 22, 1, 3, %w[volunteer.a casey.lee]],
      [saturday + 20, 22, 1, 3, %w[volunteer.b jordan.lau]]
    ]]
  ]

  catalog.each do |society, key, title, description, shifts|
    activity = Activity.find_or_create_by!(demo_key: key) do |record|
      record.society = society
      record.title = title
      record.description = description
    end
    next unless activity.previously_new_record?

    shifts.each do |date, start_hour, end_hour, capacity, logins|
      end_date = end_hour < start_hour ? date.next_day : date
      shift = activity.shifts.create!(
        starts_at: Time.zone.local(date.year, date.month, date.day, start_hour),
        ends_at: Time.zone.local(end_date.year, end_date.month, end_date.day, end_hour),
        capacity: capacity
      )
      logins.each do |login|
        begin
          Booking.register!(user: volunteers.fetch(login), shift: shift)
        rescue Booking::Conflict
          # A demo account can already hold a manually booked shift at this time.
          Rails.logger.info("Skipped overlapping sample booking for #{login} in #{title}.")
        end
      end
    end
  end
end

puts "Demo data ready. Database totals: #{Society.count} societies, #{User.count} users, " \
     "#{Activity.count} activities, #{Shift.count} shifts and #{Registration.count} registrations."
puts "Reruns preserve existing accounts, edits, shift dates and registrations. " \
     "Use a separate empty database to generate fresh future demo dates."
