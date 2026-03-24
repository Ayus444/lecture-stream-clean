FROM node:20-alpine

# Install FFmpeg
RUN apk add --no-cache ffmpeg

# Create temp directory
RUN mkdir -p /app/temp

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci --production

# Copy source
COPY . .

EXPOSE 4000

CMD ["node", "server.js"]
