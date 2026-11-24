class Shift < ApplicationRecord
  belongs_to :activity
  has_many :registrations

  validates :starts_at, :ends_at, presence: true
  validates :capacity, numericality: { only_integer: true, in: 1..2_147_483_647 }
  validate :end_follows_start

  private

  def end_follows_start
    if starts_at && ends_at && ends_at <= starts_at
      errors.add(:ends_at, "must be later than the start time")
    end
  end
end
