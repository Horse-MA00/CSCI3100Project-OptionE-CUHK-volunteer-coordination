class BookingLock < ApplicationRecord
  # One database row serializes schedule writes across societies. A per-shift
  # lock would let one student concurrently book two different overlapping shifts.
  # The upsert also creates this row on a fresh database loaded from schema.rb.
  def self.synchronize
    transaction(requires_new: true) do
      upsert({ id: 1 }, record_timestamps: false)
      lock.find(1)
      yield
    end
  end
end
