# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_11_25_000001) do
  create_table "activities", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "society_id", null: false
    t.string "title", null: false
    t.text "description"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "demo_key", limit: 64
    t.index ["demo_key"], name: "index_activities_on_demo_key", unique: true
    t.index ["society_id"], name: "index_activities_on_society_id"
  end

  create_table "booking_locks", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
  end

  create_table "memberships", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "society_id", null: false
    t.string "role", default: "member", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["society_id", "user_id"], name: "index_memberships_on_society_id_and_user_id", unique: true
    t.index ["society_id"], name: "index_memberships_on_society_id"
    t.index ["user_id"], name: "index_memberships_on_user_id"
    t.check_constraint "`role` in (_utf8mb4'member',_utf8mb4'organizer')", name: "memberships_valid_role"
  end

  create_table "registrations", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "shift_id", null: false
    t.string "status", null: false
    t.datetime "queued_at"
    t.string "attendance", default: "unmarked", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["shift_id", "status", "queued_at"], name: "registrations_queue"
    t.index ["shift_id"], name: "index_registrations_on_shift_id"
    t.index ["user_id", "shift_id"], name: "index_registrations_on_user_id_and_shift_id", unique: true
    t.index ["user_id"], name: "index_registrations_on_user_id"
    t.check_constraint "(`status` <> _utf8mb4'waitlisted') or (`queued_at` is not null)", name: "registrations_waitlisted_at"
    t.check_constraint "`attendance` in (_utf8mb4'unmarked',_utf8mb4'present',_utf8mb4'absent')", name: "registrations_valid_attendance"
    t.check_constraint "`status` in (_utf8mb4'confirmed',_utf8mb4'waitlisted',_utf8mb4'cancelled')", name: "registrations_valid_status"
  end

  create_table "shifts", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "activity_id", null: false
    t.datetime "starts_at", null: false
    t.datetime "ends_at", null: false
    t.integer "capacity", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["activity_id"], name: "index_shifts_on_activity_id"
    t.index ["starts_at"], name: "index_shifts_on_starts_at"
    t.check_constraint "`capacity` > 0", name: "shifts_positive_capacity"
    t.check_constraint "`ends_at` > `starts_at`", name: "shifts_valid_interval"
  end

  create_table "societies", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["name"], name: "index_societies_on_name", unique: true
  end

  create_table "users", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name", null: false
    t.string "email", limit: 254, null: false
    t.string "password_digest", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["email"], name: "index_users_on_email", unique: true
  end

  add_foreign_key "activities", "societies"
  add_foreign_key "memberships", "societies"
  add_foreign_key "memberships", "users"
  add_foreign_key "registrations", "shifts"
  add_foreign_key "registrations", "users"
  add_foreign_key "shifts", "activities"
end
