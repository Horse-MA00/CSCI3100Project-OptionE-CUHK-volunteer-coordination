class User < ApplicationRecord
  has_secure_password

  has_many :memberships
  has_many :societies, through: :memberships
  has_many :registrations

  before_validation { self.email = email.to_s.strip.downcase }

  validates :name, presence: true, length: { maximum: 255 }
  validates :email, presence: true, length: { maximum: 254 },
                    format: { with: URI::MailTo::EMAIL_REGEXP },
                    uniqueness: { case_sensitive: false }
  validates :password, length: { minimum: 8 }, allow_nil: true
end
