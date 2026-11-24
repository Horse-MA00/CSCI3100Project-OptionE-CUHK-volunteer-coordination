ENV["RAILS_ENV"] = "test"
require_relative "../../spec/coverage_helper"
require_relative "../../config/environment"
require "rspec/expectations"
require_relative "../../spec/support/sample_records"

abort "Acceptance scenarios must use the test environment" unless Rails.env.test?
ActiveRecord::Migration.maintain_test_schema!

module ApiScenario
  def api_client(user)
    ActionDispatch::Integration::Session.new(Rails.application).tap do |client|
      client.host! "www.example.com"
      json_request(client, :post, "/api/session", {email: user.email, password: SampleRecords::TEST_PASSWORD}, status: 200)
    end
  end

  def json_request(client, method, path, params = {}, status:)
    client.public_send(method, path, params: params, as: :json)
    expect(client.response.status).to eq(status), -> { "#{method} #{path} returned #{client.response.status}: #{client.response.body}" }
    client.response.parsed_body
  end
end

World(SampleRecords, ApiScenario, RSpec::Matchers)

Around do |_scenario, run|
  ActiveRecord::Base.transaction do
    run.call
    raise ActiveRecord::Rollback
  end
end
