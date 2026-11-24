module Api
  class CalendarsController < BaseController
    def show
      month = params[:month]
      unless month.is_a?(String) && month.match?(/\A[1-9]\d{3}-(0[1-9]|1[0-2])\z/)
        raise ActionController::BadRequest, "month must be YYYY-MM with a year between 1000 and 9999."
      end

      first_day = Date.iso8601("#{month}-01")
      entries = calendar_shifts(first_day).map do |shift|
        status = shift.personal_status || (shift.available_places.positive? ? "open" : "waitlist_only")
        shift.slice(:id, :starts_at, :ends_at).merge(
          activity: { id: shift.activity_id, title: shift.activity_title },
          society: { id: shift.society_id, name: shift.society_name },
          available_places: shift.available_places, calendar_status: status
        )
      end
      render json: { month: month, shifts: entries }
    end

    private

    def calendar_shifts(first_day)
      bounds = {
        month_start: [first_day.in_time_zone, Time.utc(1000)].max,
        month_end: first_day.next_month.in_time_zone, viewer: current_user.id, now: Time.current
      }
      # One read keeps seat counts, personal status and availability on the same
      # snapshot. A shift extending past month-end can overlap a booking outside
      # this month's results, so only the displayed shift uses the month bounds.
      Shift.find_by_sql([<<~SQL, bounds])
        SELECT shifts.id, shifts.starts_at, shifts.ends_at, shifts.activity_id,
               activities.title AS activity_title, societies.id AS society_id,
               societies.name AS society_name, mine.status AS personal_status,
               shifts.capacity - (
                 SELECT COUNT(*) FROM registrations seats
                 WHERE seats.shift_id = shifts.id AND seats.status = 'confirmed'
               ) AS available_places
        FROM shifts
        JOIN activities ON activities.id = shifts.activity_id
        JOIN societies ON societies.id = activities.society_id
        LEFT JOIN registrations mine
          ON mine.shift_id = shifts.id AND mine.user_id = :viewer
          AND mine.status IN ('confirmed', 'waitlisted')
        WHERE shifts.starts_at < :month_end AND shifts.ends_at > :month_start
          AND (mine.id IS NOT NULL OR (shifts.starts_at > :now AND NOT EXISTS (
            SELECT 1 FROM registrations held
            JOIN shifts booked ON booked.id = held.shift_id
            WHERE held.user_id = :viewer AND held.status = 'confirmed'
              AND booked.starts_at < shifts.ends_at AND booked.ends_at > shifts.starts_at
          )))
        ORDER BY shifts.starts_at, shifts.id
      SQL
    end
  end
end
