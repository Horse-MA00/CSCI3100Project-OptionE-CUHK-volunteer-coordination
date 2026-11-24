module Api
  class BaseController < ApplicationController
    include ApiRepresentations

    wrap_parameters false
    before_action :no_store
    before_action :require_json_write
    before_action :require_login
    before_action :validate_path_ids

    rescue_from ActiveRecord::RecordNotFound do
      render_error("Record not found.", :not_found)
    end

    rescue_from ActiveRecord::RecordInvalid do |exception|
      render json: { error: "Validation failed.", details: exception.record.errors.to_hash },
             status: :unprocessable_entity
    end

    rescue_from ActiveRecord::RecordNotUnique do
      render_error("A record with those details already exists.", :conflict)
    end

    rescue_from ActiveRecord::ValueTooLong do
      render_error("A field exceeds the maximum allowed length.", :unprocessable_entity)
    end

    rescue_from ActionController::BadRequest do |exception|
      render_error(exception.message, :bad_request)
    end

    rescue_from ActionDispatch::Http::Parameters::ParseError do
      render_error("Invalid JSON.", :bad_request)
    end

    rescue_from ActionController::InvalidAuthenticityToken do
      render json: { error: "The CSRF token is missing or invalid.", csrf_token: form_authenticity_token },
             status: :unprocessable_entity
    end

    rescue_from Booking::Conflict do |exception|
      render_error(exception.message, :conflict)
    end

    rescue_from Attendance::Forbidden do |exception|
      render_error(exception.message, :forbidden)
    end

    private

    def current_user
      @current_user ||= User.find_by(id: session[:user_id]) if session[:user_id]
    end

    def require_login
      render_error("Please sign in.", :unauthorized) unless current_user
    end

    def validate_path_ids
      request.path_parameters.slice(:id, :activity_id, :shift_id).each do |key, value|
        integer_field!(value, key)
      end
    end

    def require_json_write
      return if request.get? || request.head?
      return if request.media_type == "application/json"
      return if request.delete? && request.content_length.zero?

      render_error("Send a JSON request with Content-Type: application/json.", :unsupported_media_type)
    end

    def render_error(message, status)
      render json: { error: message }, status: status
    end

    def require_organizer(society_id)
      return true if Membership.exists?(user_id: current_user.id, society_id: society_id, role: "organizer")

      render_error("Organizer access to this society is required.", :forbidden)
      false
    end

    def session_payload
      { user: current_user && session_user_json(current_user), csrf_token: form_authenticity_token }
    end

    def start_session(user)
      reset_session
      session[:user_id] = user.id
      @current_user = user
    end

    # Clients may send a flat JSON object or wrap it in the resource name.
    def input_fields(resource, *keys)
      source = params.key?(resource) ? params[resource] : params
      unless source.is_a?(ActionController::Parameters)
        raise ActionController::BadRequest, "#{resource} must be an object."
      end

      keys.each_with_object({}) do |key, fields|
        fields[key] = source[key] if source.key?(key)
      end
    end

    def require_field!(fields, key)
      fields.fetch(key) { raise ActionController::BadRequest, "#{key} is required." }
    end

    def shift_attributes(fields = input_fields(:shift, :starts_at, :ends_at, :capacity), complete: false)
      raise ActionController::BadRequest, "Provide starts_at, ends_at or capacity." if fields.empty?
      %i[starts_at ends_at capacity].each { |key| require_field!(fields, key) } if complete

      attributes = {}
      %i[starts_at ends_at].each do |key|
        attributes[key] = datetime_field!(fields[key], key) if fields.key?(key)
      end
      if fields.key?(:capacity)
        attributes[:capacity] = integer_field!(fields[:capacity], :capacity)
        raise ActionController::BadRequest, "capacity exceeds the integer limit." if attributes[:capacity] > 2_147_483_647
      end
      attributes
    end

    def text_field!(value, key)
      return value if value.is_a?(String)

      raise ActionController::BadRequest, "#{key} must be a string."
    end

    def integer_field!(value, key)
      if (value.is_a?(Integer) || value.is_a?(String)) && value.to_s.match?(/\A[0-9]{1,19}\z/)
        integer = value.to_i
        return integer if integer <= 9_223_372_036_854_775_807
      end
      raise ActionController::BadRequest, "#{key} must be a non-negative integer."
    end

    def datetime_field!(value, key)
      if value.is_a?(String) && value.match?(/\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)
        Date.iso8601(value[0, 10])
        timestamp = Time.zone.iso8601(value)
        return timestamp if timestamp.utc.year.between?(1000, 9999)
      end
      raise ArgumentError
    rescue ArgumentError
      raise ActionController::BadRequest, "#{key} must be an ISO 8601 date and time."
    end
  end
end
