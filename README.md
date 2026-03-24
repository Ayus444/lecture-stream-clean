# ⚡ LectureCast — Private Video Streaming Platform

Stream private lecture videos via Cloudflare CDN with HLS adaptive streaming.  
Zero buffering, mobile-first, YouTube-quality playback.

## Stack
- **Backend**: Node.js + Express + FFmpeg
- **Storage**: Cloudflare R2 (S3-compatible object storage)
- **CDN**: Cloudflare (global edge network)
- **Streaming**: HLS (HTTP Live Streaming) via hls.js
- **Source**: Telegram Bot API or direct URL
- **Frontend**: Vanilla HTML/JS SPA with hls.js player

## Quick Start

```bash
# 1. Install FFmpeg
sudo apt install -y ffmpeg

# 2. Configure environment
cd backend
cp .env.example .env
# Fill in your Cloudflare R2 and Telegram credentials

# 3. Install and run
npm install
npm start

# 4. Open frontend/index.html in a browser
# Default login: admin / changeme123
```

## Full Deployment → see docs/DEPLOYMENT.md

## Pipeline
```
Telegram/URL → Download → FFmpeg HLS → R2 Upload → CDN → hls.js Player
```

## Features
- 🔐 JWT authentication (login/register)
- 📱 Mobile-responsive, Android-optimized
- ⚡ HLS adaptive streaming (auto quality)
- 🎯 Resume playback (saved locally)
- 🚀 Playback speed: 0.75×, 1×, 1.25×, 1.5×, 1.75×, 2×
- ⌨️ Keyboard shortcuts (Space, ←→ seek, F fullscreen)
- 🤖 Telegram Bot API integration
- ☁️ Cloudflare R2 + CDN delivery
- 🔒 Signed URL support for private access
- ⏱️ Real-time processing status
