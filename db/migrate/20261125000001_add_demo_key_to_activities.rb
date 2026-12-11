class AddDemoKeyToActivities < ActiveRecord::Migration[7.1]
  def change
    add_column :activities, :demo_key, :string, limit: 64
    add_index :activities, :demo_key, unique: true
  end
end
