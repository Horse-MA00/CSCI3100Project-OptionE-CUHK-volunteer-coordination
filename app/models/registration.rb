class Registration < ApplicationRecord
  STATUSES = %w[confirmed waitlisted cancelled].freeze
  ATTENDANCE = %w[unmarked present absent].freeze

  belongs_to :user
  belongs_to :shift

  scope :confirmed, -> { where(status: "confirmed") }
  scope :waiting_list, -> { where(status: "waitlisted").order(:queued_at, :id) }

  validates :status, inclusion: { in: STATUSES }
  validates :attendance, inclusion: { in: ATTENDANCE }
  validates :user_id, uniqueness: { scope: :shift_id }
  validates :queued_at, presence: true, if: -> { status == "waitlisted" }
end
