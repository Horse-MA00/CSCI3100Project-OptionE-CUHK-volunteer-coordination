module Api
  class ActivitiesController < BaseController
    def index
      activities = Activity.preload(:society, :shifts).order(created_at: :desc, id: :desc)
      if params.key?(:society_id)
        activities = activities.where(society_id: integer_field!(params[:society_id], :society_id))
      end
      if params.key?(:date)
        day = filter_date
        # An overnight shift is discoverable on either local calendar day.
        shifts = Shift.where("starts_at < ? AND ends_at > ?", day.next_day.in_time_zone, day.in_time_zone)
        activities = activities.where(id: shifts.select(:activity_id))
      end
      render json: { activities: activities_json(activities) }
    end

    def show
      activity = Activity.preload(:society, :shifts).find(params[:id])
      render json: { activity: activities_json([activity]).first }
    end

    def create
      fields = input_fields(:activity, :society_id, :title, :description, :initial_shift)
      society = Society.find(integer_field!(require_field!(fields, :society_id), :society_id))
      return unless require_organizer(society.id)

      require_field!(fields, :title)
      initial_shift = fields[:initial_shift]
      if fields.key?(:initial_shift) && !initial_shift.is_a?(ActionController::Parameters)
        raise ActionController::BadRequest, "initial_shift must be an object."
      end

      activity = Activity.transaction(requires_new: true) do
        record = society.activities.create!(activity_attributes(fields))
        record.shifts.create!(shift_attributes(initial_shift, complete: true)) if fields.key?(:initial_shift)
        record
      end
      render json: { activity: activities_json([activity]).first }, status: :created
    end

    def update
      activity = Activity.find(params[:id])
      return unless require_organizer(activity.society_id)

      fields = input_fields(:activity, :title, :description)
      raise ActionController::BadRequest, "Provide title or description." if fields.empty?

      attributes = activity_attributes(fields)
      activity = BookingLock.synchronize do
        Activity.lock.find(activity.id).tap { |record| record.update!(attributes) }
      end
      render json: { activity: activities_json([activity]).first }
    end

    def destroy
      activity = Activity.find(params[:id])
      return unless require_organizer(activity.society_id)

      ActivityDeletion.call!(activity: activity)
      render json: { message: "Activity deleted." }
    end

    private

    def activity_attributes(fields)
      fields.slice(:title, :description).each { |key, value| text_field!(value, key) }
    end

    def filter_date
      value = params[:date]
      return Date.iso8601(value) if value.is_a?(String) && value.match?(/\A\d{4}-\d{2}-\d{2}\z/)

      raise Date::Error
    rescue Date::Error
      raise ActionController::BadRequest, "date must be a calendar date in YYYY-MM-DD format."
    end
  end
end
