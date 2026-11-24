class CreateVolunteerPlatform < ActiveRecord::Migration[7.1]
  def change
    create_table :users do |t|
      t.string :name, null: false
      t.string :email, null: false, limit: 254
      t.string :password_digest, null: false
      t.timestamps
      t.index :email, unique: true
    end

    create_table :societies do |t|
      t.string :name, null: false
      t.timestamps
      t.index :name, unique: true
    end

    create_table :memberships do |t|
      t.references :user, null: false, foreign_key: true
      t.references :society, null: false, foreign_key: true
      t.string :role, null: false, default: "member"
      t.timestamps
      t.index [:society_id, :user_id], unique: true
      t.check_constraint "role IN ('member', 'organizer')", name: "memberships_valid_role"
    end

    create_table :activities do |t|
      t.references :society, null: false, foreign_key: true
      t.string :title, null: false
      t.text :description
      t.timestamps
    end

    create_table :shifts do |t|
      t.references :activity, null: false, foreign_key: true
      t.datetime :starts_at, null: false
      t.datetime :ends_at, null: false
      t.integer :capacity, null: false
      t.timestamps
      t.index :starts_at
      t.check_constraint "ends_at > starts_at", name: "shifts_valid_interval"
      t.check_constraint "capacity > 0", name: "shifts_positive_capacity"
    end

    create_table :registrations do |t|
      t.references :user, null: false, foreign_key: true
      t.references :shift, null: false, foreign_key: true
      t.string :status, null: false
      t.datetime :queued_at, precision: 6
      t.string :attendance, null: false, default: "unmarked"
      t.timestamps
      t.index [:user_id, :shift_id], unique: true
      t.index [:shift_id, :status, :queued_at], name: "registrations_queue"
      t.check_constraint "status IN ('confirmed', 'waitlisted', 'cancelled')", name: "registrations_valid_status"
      t.check_constraint "attendance IN ('unmarked', 'present', 'absent')", name: "registrations_valid_attendance"
      t.check_constraint "status <> 'waitlisted' OR queued_at IS NOT NULL", name: "registrations_waitlisted_at"
    end

    create_table :booking_locks
  end
end
