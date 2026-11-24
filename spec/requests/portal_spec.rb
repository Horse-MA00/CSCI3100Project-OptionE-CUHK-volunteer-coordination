require_relative "../rails_helper"

RSpec.describe "Browser and API entry points", type: :request do
  it "serves the browser application to HTML clients" do
    get "/", headers: { "Accept" => "text/html" }

    expect(response).to have_http_status(:ok)
    expect(response.media_type).to eq("text/html")
    expect(response.body).to include("/portal/app.js")
  end

  it "preserves discovery for JSON clients and the original curl entry point" do
    [ ["/api", "application/json"], ["/", "application/json"], ["/", "*/*"] ].each do |path, accept|
      get path, headers: { "Accept" => accept }

      expect(response).to have_http_status(:ok)
      expect(response.parsed_body.fetch("session_url")).to eq("/api/session")
    end
  end
end
