class Activity < ApplicationRecord
  belongs_to :society
  has_many :shifts

  validates :title, presence: true, length: { maximum: 255 }
end
