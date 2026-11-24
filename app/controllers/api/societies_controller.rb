module Api
  class SocietiesController < BaseController
    def index
      societies = Society.order(:name, :id).map { |society| society.slice(:id, :name) }
      render json: { societies: societies }
    end
  end
end
