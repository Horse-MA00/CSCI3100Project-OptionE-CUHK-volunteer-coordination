class Booking
  class Conflict < StandardError; end
  QUEUE_TIME_PRECISION = Rational(1, 1_000_000)

  def self.register!(user:, shift:)
    BookingLock.synchronize do
      shift = Shift.lock.find(shift.id)
      promote_waiting!(shift)
      registration = shift.registrations.lock.find_by(user_id: user.id)
      next registration if registration && registration.status != "cancelled"

      if overlaps_confirmed_shift?(user.id, shift)
        raise Conflict, "This shift overlaps another confirmed shift in your schedule."
      end

      registration ||= Registration.new(user: user, shift: shift)
      if confirmed_count(shift) < shift.capacity
        registration.update!(status: "confirmed", queued_at: nil, attendance: "unmarked")
      else
        registration.update!(status: "waitlisted", queued_at: next_queue_time(shift), attendance: "unmarked")
      end
      registration
    end
  end

  def self.cancel!(user:, shift:)
    BookingLock.synchronize do
      shift = Shift.lock.find(shift.id)
      registration = shift.registrations.lock.find_by(user_id: user.id)
      raise Conflict, "You do not have a registration for this shift." unless registration
      next registration if registration.status == "cancelled"

      released_time = registration.status == "confirmed"
      registration.update!(status: "cancelled", queued_at: nil, attendance: "unmarked")
      promote_waiting!(shift)
      revisit_waitlists!(user.id) if released_time
      registration
    end
  end

  # Called within BookingLock.synchronize by booking and capacity changes.
  # InnoDB locking reads use the current data even under REPEATABLE READ.
  def self.confirmed_count(shift)
    shift.registrations.confirmed.lock.pluck(:id).size
  end

  def self.promote_waiting!(shift)
    vacancies = shift.capacity - confirmed_count(shift)
    return if vacancies <= 0

    shift.registrations.waiting_list.lock.each do |candidate|
      next if overlaps_confirmed_shift?(candidate.user_id, shift)

      candidate.update!(status: "confirmed", queued_at: nil)
      vacancies -= 1
      break if vacancies.zero?
    end
  end

  def self.overlaps_confirmed_shift?(user_id, shift)
    Registration.confirmed.joins(:shift).where(user_id: user_id)
                .where("shifts.starts_at < ? AND shifts.ends_at > ?", shift.ends_at, shift.starts_at)
                .lock.exists?
  end
  private_class_method :overlaps_confirmed_shift?

  # Called within BookingLock.synchronize after cancellation or activity deletion.
  # Releasing confirmed times can restore eligibility elsewhere. Visit queues in
  # original signup order; each promotes its own first eligible applicant while
  # checking for conflicts with every earlier promotion.
  def self.revisit_waitlists!(user_ids)
    shift_ids = Registration.where(user_id: user_ids).waiting_list.lock.pluck(:shift_id).uniq
    shift_ids.each { |shift_id| promote_waiting!(Shift.lock.find(shift_id)) }
  end

  # Rejoining a queue takes a new place even when the clock repeats and the
  # reused registration has a lower ID than somebody already in the queue.
  def self.next_queue_time(shift)
    now = Time.current
    tail = shift.registrations.waiting_list.reverse_order.lock.first
    tail ? [now, tail.queued_at + QUEUE_TIME_PRECISION].max : now
  end
  private_class_method :next_queue_time
end
