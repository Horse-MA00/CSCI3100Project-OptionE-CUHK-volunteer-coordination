FROM ruby:3.3.8-slim-bookworm

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential default-libmysqlclient-dev pkg-config libyaml-dev \
    && rm -rf /var/lib/apt/lists/*
RUN gem install bundler -v 2.6.9 --no-document
COPY Gemfile Gemfile.lock ./
RUN bundle _2.6.9_ install --jobs 4
COPY . .
EXPOSE 3000
CMD ["bundle", "exec", "rails", "server", "-b", "0.0.0.0"]
