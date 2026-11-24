module Api
  class InfoController < BaseController
    skip_before_action :require_login

    def show
      render json: {
        name: "Student Society Volunteer Coordination",
        description: "CUHK society activities and volunteer shifts",
        session_url: api_session_path,
        health_url: rails_health_check_path
      }
    end
  end
end
