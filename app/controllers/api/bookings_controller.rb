module Api
  class BookingsController < BaseController
    def create
      registration = Booking.register!(user: current_user, shift: Shift.find(params[:shift_id]))
      render json: { registration: registration_json(registration) }, status: :created
    end

    def destroy
      registration = Booking.cancel!(user: current_user, shift: Shift.find(params[:shift_id]))
      render json: { registration: registration_json(registration) }
    end
  end
end
