class ActivityDeletion
  def self.call!(activity:)
    BookingLock.synchronize do
      activity = Activity.lock.find(activity.id)
      shift_ids = activity.shifts.lock.pluck(:id)
      registrations = Registration.where(shift_id: shift_ids)
      released_user_ids = registrations.confirmed.lock.pluck(:user_id).uniq

      # Attendance is stored on registrations. Remove children first so the
      # database foreign keys remain valid throughout the transaction.
      registrations.delete_all
      Shift.where(id: shift_ids).delete_all
      activity.destroy!
      Booking.revisit_waitlists!(released_user_ids)
      activity
    end
  end
end
