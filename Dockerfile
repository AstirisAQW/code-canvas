# Build the site
FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Serve the finished files
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html