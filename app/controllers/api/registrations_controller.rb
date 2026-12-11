module Api
  class RegistrationsController < BaseController
    def for_activity
      activity = Activity.find(params[:activity_id])
      return unless require_organizer(activity.society_id)

      registrations = Registration.eager_load(:shift, :user).where(shifts: { activity_id: activity.id })
                                  .order("shifts.starts_at", :shift_id, :queued_at, :id)
      queue_positions = Hash.new(0)
      rows = registrations.map do |registration|
        position = (queue_positions[registration.shift_id] += 1) if registration.status == "waitlisted"
        registration_json(registration).merge(
          created_at: registration.created_at, updated_at: registration.updated_at,
          user: registration.user.slice(:id, :name, :email),
          shift: registration.shift.slice(:id, :starts_at, :ends_at),
          waitlist_position: position
        )
      end
      render json: { registrations: rows }
    end

    def index
      shift = Shift.eager_load(:activity).find(params[:shift_id])
      return unless require_organizer(shift.activity.society_id)

      registrations = shift.registrations.preload(:user).order(:queued_at, :id)
      render json: {
        registrations: registrations.map do |registration|
          registration_json(registration).merge(user: registration.user.slice(:id, :name))
        end
      }
    end

    def attendance
      registration = Registration.eager_load(shift: :activity).find(params[:id])
      return unless require_organizer(registration.shift.activity.society_id)

      fields = input_fields(:registration, :attendance)
      value = text_field!(require_field!(fields, :attendance), :attendance)
      unless Registration::ATTENDANCE.include?(value)
        return render_error("attendance must be unmarked, present or absent.", :unprocessable_entity)
      end

      updated = Attendance.mark!(organizer: current_user, registration: registration, attendance: value)
      render json: { registration: registration_json(updated) }
    end

    def mine
      registrations = Registration.where(user_id: current_user.id).eager_load(shift: { activity: :society })
                                  .order(updated_at: :desc, id: :desc)
      render json: {
        registrations: registrations.map do |registration|
          registration_json(registration).merge(shift: schedule_shift_json(registration.shift))
        end
      }
    end

    def schedule
      shifts = Shift.joins(:registrations).where(registrations: { user_id: current_user.id, status: "confirmed" })
                   .eager_load(activity: :society).order(:starts_at, :id)
      render json: { shifts: shifts.map { |shift| schedule_shift_json(shift) } }
    end
  end
end
