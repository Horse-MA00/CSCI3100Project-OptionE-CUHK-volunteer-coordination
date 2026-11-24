Given("two societies and separate organizer and volunteer accounts") do
  @society_a, @society_b = [create_society("Art"), create_society("Music")]
  first_organizer = create_user("Art organizer")
  second_organizer = create_user("Music organizer")
  make_organizer(first_organizer, @society_a)
  make_organizer(second_organizer, @society_b)
  @organizer_a = api_client(first_organizer)
  @organizer_b = api_client(second_organizer)
  @alice = api_client(create_user("Alice"))
  @ben = api_client(create_user("Ben"))
end

When("the first organizer publishes an activity with a one-place shift") do
  fields = {society_id: @society_a.id, title: "Orientation", description: "Welcome incoming volunteers."}
  @activity_id = json_request(@organizer_a, :post, "/api/activities", fields, status: 201).fetch("activity").fetch("id")
  @date = 3.days.from_now.beginning_of_day + 10.hours
  shift = {starts_at: @date.iso8601, ends_at: (@date + 1.hour).iso8601, capacity: 1}
  @shift_id = json_request(@organizer_a, :post, "/api/activities/#{@activity_id}/shifts", shift, status: 201).fetch("shift").fetch("id")
end

Then("a volunteer can find the activity by its society and date") do
  query = {society_id: @society_a.id, date: @date.to_date.iso8601}
  @alice.get "/api/activities", params: query
  expect(@alice.response.status).to eq(200)
  expect(@alice.response.parsed_body.fetch("activities").pluck("id")).to include(@activity_id)
end

When("Alice registers for the shift") do
  @alice_booking = json_request(@alice, :post, "/api/shifts/#{@shift_id}/registration", status: 201).fetch("registration")
end

When("Ben registers for the same shift") do
  @ben_booking = json_request(@ben, :post, "/api/shifts/#{@shift_id}/registration", status: 201).fetch("registration")
end

Then("Alice has a confirmed place and Ben is waitlisted") do
  expect(@alice_booking.fetch("status")).to eq("confirmed")
  expect(@ben_booking.fetch("status")).to eq("waitlisted")
  result = json_request(@ben, :get, "/api/me/schedule", status: 200)
  expect(result.fetch("shifts")).to be_empty
end

When("Alice cancels her registration") do
  result = json_request(@alice, :delete, "/api/shifts/#{@shift_id}/registration", status: 200)
  expect(result.fetch("registration").fetch("status")).to eq("cancelled")
end

Then("Ben sees the shift on his personal schedule") do
  result = json_request(@ben, :get, "/api/me/schedule", status: 200)
  expect(result.fetch("shifts").pluck("id")).to contain_exactly(@shift_id)
end

Then("the first organizer can mark Ben present") do
  result = json_request(@organizer_a, :get, "/api/shifts/#{@shift_id}/registrations", status: 200)
  expect(result.fetch("registrations").pluck("id")).to include(@ben_booking.fetch("id"))
  path = "/api/registrations/#{@ben_booking.fetch("id")}/attendance"
  result = json_request(@organizer_a, :patch, path, {attendance: "present"}, status: 200)
  expect(result.fetch("registration").fetch("attendance")).to eq("present")
end

Then("the other organizer cannot view the roster or change Ben's attendance") do
  json_request(@organizer_b, :get, "/api/shifts/#{@shift_id}/registrations", status: 403)
  id = @ben_booking.fetch("id")
  json_request(@organizer_b, :patch, "/api/registrations/#{id}/attendance", {attendance: "absent"}, status: 403)
  expect(Registration.find(id).attendance).to eq("present")
end

Given("two societies offer overlapping shifts") do
  first = create_shift(create_activity(@society_a))
  @shift_id = first.id
  @overlapping_id = create_shift(create_activity(@society_b), starts_at: first.starts_at + 15.minutes).id
end

When("Alice requests the overlapping shift") do
  @alice.post "/api/shifts/#{@overlapping_id}/registration", as: :json
end

Then("her request is rejected and her first registration stays confirmed") do
  expect(@alice.response.status).to eq(409)
  result = json_request(@alice, :get, "/api/me/schedule", status: 200)
  expect(result.fetch("shifts").pluck("id")).to contain_exactly(@shift_id)
end
