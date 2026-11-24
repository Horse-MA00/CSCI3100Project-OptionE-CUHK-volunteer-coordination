class Membership < ApplicationRecord
  belongs_to :user
  belongs_to :society

  validates :role, inclusion: { in: %w[member organizer] }
  validates :user_id, uniqueness: { scope: :society_id }
end
