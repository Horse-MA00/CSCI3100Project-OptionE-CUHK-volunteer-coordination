class ShiftManagement
  def self.update!(shift:, attributes:)
    BookingLock.synchronize do
      shift = Shift.lock.find(shift.id)
      shift.assign_attributes(attributes.to_h.symbolize_keys.slice(:starts_at, :ends_at, :capacity))
      shift.validate!

      time_changed = shift.will_save_change_to_starts_at? || shift.will_save_change_to_ends_at?
      if time_changed && shift.registrations.where(status: %w[confirmed waitlisted]).lock.exists?
        raise Booking::Conflict, "A shift with active registrations cannot be rescheduled."
      end

      if shift.capacity < Booking.confirmed_count(shift)
        raise Booking::Conflict, "Capacity cannot be lower than the number of confirmed volunteers."
      end

      shift.save!
      Booking.promote_waiting!(shift)
      shift
    end
  end
end
