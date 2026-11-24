class Attendance
  class Forbidden < Booking::Conflict; end

  def self.mark!(organizer:, registration:, attendance:)
    BookingLock.synchronize do
      registration = Registration.lock.find(registration.id)
      shift = Shift.lock.find(registration.shift_id)
      society_id = Activity.lock.find(shift.activity_id).society_id

      unless Membership.where(user_id: organizer.id, society_id: society_id, role: "organizer").lock.exists?
        raise Forbidden, "Only an organizer of this society can change attendance."
      end
      unless registration.status == "confirmed"
        raise Booking::Conflict, "Attendance can only be recorded for a confirmed volunteer."
      end

      registration.update!(attendance: attendance)
      registration
    end
  end
end
