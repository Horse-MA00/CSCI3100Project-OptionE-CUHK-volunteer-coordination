module ApiRepresentations
  private

  def session_user_json(user)
    memberships = Membership.where(user_id: user.id).order(:society_id)
    user.slice(:id, :name, :email).merge(
      memberships: memberships.map { |membership| membership.slice(:society_id, :role) }
    )
  end

  def shift_json(shift)
    shift.slice(:id, :activity_id, :starts_at, :ends_at, :capacity)
  end

  def activities_json(activities)
    shift_ids = activities.flat_map { |activity| activity.shifts.map(&:id) }
    counts = Registration.where(shift_id: shift_ids, status: %w[confirmed waitlisted])
                         .group(:shift_id, :status).count
    activities.map do |activity|
      shifts = activity.shifts.sort_by { |shift| [shift.starts_at, shift.id] }.map do |shift|
        confirmed = counts.fetch([shift.id, "confirmed"], 0)
        shift_json(shift).merge(
          confirmed_count: confirmed,
          waitlisted_count: counts.fetch([shift.id, "waitlisted"], 0),
          available_places: shift.capacity - confirmed
        )
      end
      activity.slice(:id, :society_id, :title, :description, :created_at, :updated_at)
              .merge(society: activity.society.slice(:id, :name), shifts: shifts)
    end
  end

  def registration_json(registration)
    registration.slice(:id, :user_id, :shift_id, :status, :queued_at, :attendance)
  end

  def schedule_shift_json(shift)
    activity = shift.activity
    shift_json(shift).merge(
      activity: activity.slice(:id, :title, :society_id),
      society: activity.society.slice(:id, :name)
    )
  end
end
