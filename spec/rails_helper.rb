ENV["RAILS_ENV"] = "test"
require_relative "coverage_helper"
require_relative "../config/environment"
require "rspec/rails"
require_relative "support/sample_records"

abort "Backend specs must use the test environment" unless Rails.env.test?
ActiveRecord::Migration.maintain_test_schema!

RSpec.configure do |config|
  config.use_transactional_fixtures = true
  config.include SampleRecords
  config.order = :random
end
