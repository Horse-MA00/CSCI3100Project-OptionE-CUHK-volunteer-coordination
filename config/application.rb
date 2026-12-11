require_relative "boot"
require "rails"
require "active_model/railtie"
require "active_record/railtie"
require "action_controller/railtie"
require "action_view/railtie"

Bundler.require(*Rails.groups)

module VolunteerCoordination
  class Application < Rails::Application
    config.load_defaults 8.1
    config.time_zone = "Asia/Hong_Kong"
    config.session_store :cookie_store, key: "_volunteer_coordination", same_site: :lax, httponly: true
    config.filter_parameters += %i[password password_confirmation csrf_token]
    config.hosts << ENV["RENDER_EXTERNAL_HOSTNAME"] if ENV["RENDER_EXTERNAL_HOSTNAME"].present?
    config.hosts << ENV["RAILWAY_PUBLIC_DOMAIN"] if ENV["RAILWAY_PUBLIC_DOMAIN"].present?
  end
end
