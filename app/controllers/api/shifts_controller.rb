module Api
  class ShiftsController < BaseController
    def create
      activity = Activity.find(params[:activity_id])
      return unless require_organizer(activity.society_id)

      shift = activity.shifts.create!(shift_attributes(complete: true))
      render json: { shift: shift_json(shift) }, status: :created
    end

    def update
      shift = Shift.includes(:activity).find(params[:id])
      return unless require_organizer(shift.activity.society_id)

      updated = ShiftManagement.update!(shift: shift, attributes: shift_attributes)
      render json: { shift: shift_json(updated) }
    end
  end
end
