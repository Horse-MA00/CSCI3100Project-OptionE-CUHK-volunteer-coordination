module Api
  class ShiftsController < BaseController
    def create
      activity = Activity.find(params[:activity_id])
      return unless require_organizer(activity.society_id)

      attributes = shift_attributes(complete: true)
      shift = BookingLock.synchronize do
        Activity.lock.find(activity.id).shifts.create!(attributes)
      end
      render json: { shift: shift_json(shift) }, status: :created
    end

    def update
      shift = Shift.eager_load(:activity).find(params[:id])
      return unless require_organizer(shift.activity.society_id)

      updated = ShiftManagement.update!(shift: shift, attributes: shift_attributes)
      render json: { shift: shift_json(updated) }
    end
  end
end
