module Api
  class UsersController < BaseController
    skip_before_action :require_login, only: :create

    def create
      fields = input_fields(:user, :name, :email, :password)
      %i[name email password].each { |key| text_field!(require_field!(fields, key), key) }
      fields[:email] = fields[:email].strip.downcase
      user = User.create!(fields)
      start_session(user)
      render json: session_payload, status: :created
    end
  end
end
