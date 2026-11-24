module Api
  class SessionsController < BaseController
    skip_before_action :require_login, only: %i[show create]

    def show
      render json: session_payload
    end

    def create
      fields = input_fields(:session, :email, :password)
      email = text_field!(require_field!(fields, :email), :email).strip.downcase
      password = text_field!(require_field!(fields, :password), :password)
      user = User.authenticate_by(email: email, password: password) if password.bytesize <= 72
      unless user
        return render json: { error: "Invalid email or password.", csrf_token: form_authenticity_token },
                      status: :unauthorized
      end
      start_session(user)
      render json: session_payload
    end

    def destroy
      reset_session
      @current_user = nil
      render json: session_payload
    end
  end
end
