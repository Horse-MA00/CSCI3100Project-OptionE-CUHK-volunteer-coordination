Rails.application.routes.draw do
  get "/", to: "api/info#show", constraints: ->(request) { request.format.json? || request.get_header("HTTP_ACCEPT") == "*/*" }
  root "portal#show"
  get "api", to: "api/info#show", defaults: { format: :json }
  get "up" => "rails/health#show", as: :rails_health_check

  namespace :api, defaults: { format: :json } do
    resource :session, only: %i[show create destroy]
    post "signup", to: "users#create"

    resources :societies, only: :index
    resources :activities, only: %i[index show create update destroy] do
      resources :shifts, only: :create
      get :registrations, to: "registrations#for_activity"
    end
    resources :shifts, only: :update do
      resource :registration, only: %i[create destroy], controller: "bookings"
      resources :registrations, only: :index
    end
    patch "registrations/:id/attendance", to: "registrations#attendance"
    get "me/registrations", to: "registrations#mine"
    get "me/schedule", to: "registrations#schedule"
    get "me/calendar", to: "calendars#show"
  end
end
