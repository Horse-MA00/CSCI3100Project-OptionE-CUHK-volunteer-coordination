if ENV["COVERAGE"] == "1"
  require "simplecov"

  SimpleCov.start do
    root File.expand_path("..", __dir__)
    command_name File.basename($PROGRAM_NAME)
    track_files "app/**/*.rb"
    add_filter { |source| !source.filename.start_with?("#{root}/app/") }
  end
end
