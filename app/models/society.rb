class Society < ApplicationRecord
  has_many :memberships
  has_many :users, through: :memberships
  has_many :activities

  validates :name, presence: true, uniqueness: true, length: { maximum: 255 }
end
