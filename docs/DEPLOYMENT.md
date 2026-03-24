# LectureCast — Full Deployment Guide

## ─── PROJECT STRUCTURE ────────────────────────────────────────────────────

```
lecture-stream/
├── backend/
│   ├── server.js                  # Express entry point
│   ├── package.json
│   ├── .env.example               # Copy to .env and fill in values
│   ├── middleware/
│   │   └── auth.js                # JWT authentication
│   ├── routes/
│   │   ├── auth.js                # Login / register endpoints
│   │   ├── videos.js              # Video CRUD + ingest pipeline
│   │   └── telegram.js            # Telegram bot webhook
│   ├── services/
│   │   ├── r2.js                  # Cloudflare R2 upload/delete
│   │   ├── ffmpeg.js              # HLS conversion
│   │   └── telegram.js            # Telegram file download
│   └── temp/                      # Auto-created for temp video files
└── frontend/
    └── index.html                 # Complete SPA (auth + player + dashboard)
```

---

## ─── STEP 1: FFmpeg Installation ─────────────────────────────────────────

### Ubuntu / Debian (VPS)
```bash
sudo apt update && sudo apt install -y ffmpeg
ffmpeg -version   # verify
```

### macOS
```bash
brew install ffmpeg
```

### Windows
Download from https://ffmpeg.org/download.html  
Add `ffmpeg/bin` to PATH environment variable.

### Docker (recommended for production)
```dockerfile
FROM node:20-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --production
COPY backend/ .
EXPOSE 4000
CMD ["node", "server.js"]
```

---

## ─── STEP 2: Cloudflare R2 Setup ─────────────────────────────────────────

### 2a. Create R2 Bucket
1. Go to https://dash.cloudflare.com → R2
2. Click **Create Bucket** → name it `lecture-videos`
3. Choose a region close to your users

### 2b. Generate R2 API Keys
1. In R2 dashboard → **Manage R2 API Tokens**
2. Click **Create API Token**
3. Permissions: **Object Read & Write**
4. Scope: **Specific bucket** → `lecture-videos`
5. Copy:
   - Account ID (from URL: dash.cloudflare.com/`{ACCOUNT_ID}`)
   - Access Key ID
   - Secret Access Key

### 2c. Enable Public Access (CDN)
1. Open your R2 bucket → **Settings** → **Public Access**
2. Enable **R2.dev subdomain** — you'll get a URL like:
   `https://pub-xxxxxxxxxxxxxxxxxxxx.r2.dev`
3. **Or** connect a custom domain for branded CDN URLs:
   - Add domain e.g. `cdn.yourdomain.com`
   - Add CNAME record in Cloudflare DNS: `cdn → your-bucket.r2.cloudflarestorage.com`

### 2d. Configure CORS (required for browser HLS playback)
In R2 bucket → Settings → CORS Policy:
```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 86400
  }
]
```

---

## ─── STEP 3: Telegram Bot Setup ──────────────────────────────────────────

### 3a. Create a Bot
1. Open Telegram → search `@BotFather`
2. Send `/newbot` → follow prompts
3. Copy the **Bot Token**: `123456789:ABCdef...`

### 3b. Get File IDs from Videos
When you forward a video to your bot, use this to get file_id:

```
https://api.telegram.org/bot{YOUR_TOKEN}/getUpdates
```

Look for `message.video.file_id` in the JSON response.

⚠️ **Telegram file size limit**: 20 MB via Bot API.  
For larger files, use a **direct URL** source instead.

### 3c. Set Webhook (optional — for auto-import)
```bash
curl "https://api.telegram.org/bot{TOKEN}/setWebhook" \
  -d "url=https://yourserver.com/api/telegram/webhook"
```

---

## ─── STEP 4: Backend Configuration ───────────────────────────────────────

```bash
cd lecture-stream/backend

# Copy and fill in environment variables
cp .env.example .env
nano .env

# Install dependencies
npm install

# Start in production
npm start

# Or with auto-restart during development
npm run dev
```

### Required .env values:
```env
PORT=4000
JWT_SECRET=your_very_long_random_secret_here

TELEGRAM_BOT_TOKEN=123456789:ABCdef...

R2_ACCOUNT_ID=abc123xyz
R2_ACCESS_KEY_ID=your_key_id
R2_SECRET_ACCESS_KEY=your_secret
R2_BUCKET_NAME=lecture-videos
R2_PUBLIC_URL=https://pub-xxxx.r2.dev

ADMIN_USERNAME=admin
ADMIN_PASSWORD=yourSecurePassword123
```

---

## ─── STEP 5: Frontend Deployment ─────────────────────────────────────────

### Option A: Cloudflare Pages (recommended — free)
1. Push `frontend/` to a GitHub repo
2. Go to https://pages.cloudflare.com
3. Connect repo → Build settings: none (static HTML)
4. Set Environment Variable: `API_BASE_URL=https://yourapi.com`

Or add this to `index.html` `<head>` before the closing script:
```html
<script>window.API_BASE_URL = 'https://yourapi.com';</script>
```

### Option B: Serve from Express (same server)
```js
// Add to server.js
app.use(express.static(path.join(__dirname, '../frontend')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '../frontend/index.html')));
```

### Option C: Nginx
```nginx
server {
    listen 80;
    server_name yourdomain.com;
    root /var/www/lecture-stream/frontend;
    index index.html;
    location / { try_files $uri /index.html; }

    # Proxy API to Node backend
    location /api/ {
        proxy_pass http://localhost:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

---

## ─── STEP 6: VPS Deployment (DigitalOcean / Hetzner / AWS EC2) ──────────

```bash
# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs ffmpeg

# Clone and setup
git clone https://github.com/you/lecture-stream.git
cd lecture-stream/backend
npm ci --production
cp .env.example .env
# Edit .env with your values

# Run with PM2 (process manager)
sudo npm install -g pm2
pm2 start server.js --name lecture-api
pm2 startup  # auto-start on reboot
pm2 save
```

---

## ─── STEP 7: Cloudflare Tunnel (optional — no port forwarding needed) ───

```bash
# Install cloudflared
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o cloudflared.deb
sudo dpkg -i cloudflared.deb

# Authenticate
cloudflared tunnel login

# Create tunnel
cloudflared tunnel create lecture-api

# Route
cloudflared tunnel route dns lecture-api api.yourdomain.com

# Config file (~/.cloudflared/config.yml)
cat > ~/.cloudflared/config.yml << EOF
tunnel: <TUNNEL_ID>
credentials-file: /root/.cloudflared/<TUNNEL_ID>.json

ingress:
  - hostname: api.yourdomain.com
    service: http://localhost:4000
  - service: http_status:404
EOF

# Run as service
cloudflared service install
systemctl start cloudflared
```

---

## ─── API Reference ────────────────────────────────────────────────────────

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | /api/auth/login | No | Login → returns JWT |
| POST | /api/auth/register | No | Register new user |
| GET | /api/auth/me | Yes | Get current user |
| GET | /api/videos | Yes | List all videos |
| GET | /api/videos/:id | Yes | Get video + stream URL |
| POST | /api/videos/ingest | Yes | Trigger download+convert+upload |
| GET | /api/videos/:id/status | Yes | Poll processing status |
| PATCH | /api/videos/:id | Yes | Update title/description |
| DELETE | /api/videos/:id | Yes | Delete video + R2 files |

### Ingest payload example:
```json
{
  "title": "Week 3 - Algorithms",
  "description": "Sorting and searching",
  "source": "telegram",
  "fileId": "BQACAgIAAxk..."
}
```

Or with URL:
```json
{
  "title": "Week 4 - Data Structures",
  "source": "url",
  "url": "https://example.com/lecture4.mp4"
}
```

---

## ─── Performance Tips ─────────────────────────────────────────────────────

### For Zero-Buffering Playback
- Enable **Cloudflare Cache Rules**: cache `.ts` segments for 1 year
- Set `Cache-Control: public, max-age=31536000` on `.ts` files ✅ (already set in r2.js)
- Set `Cache-Control: no-cache` on `.m3u8` playlists ✅ (already set)
- Enable **Argo Smart Routing** in Cloudflare (paid) for 30-40% lower TTFB

### FFmpeg Quality Presets
Edit `services/ffmpeg.js`:
```js
// Faster processing, lower quality:
.addOption('-preset', 'ultrafast')
.addOption('-crf', '28')

// Better quality, slower:
.addOption('-preset', 'slow')
.addOption('-crf', '20')

// Mobile-optimized (360p):
.addOption('-vf', 'scale=trunc(oh*a/2)*2:360')
```

### Add Multi-Bitrate HLS (ABR)
For true adaptive bitrate like YouTube, generate multiple quality levels:
```
360p  → 800kbps
540p  → 1500kbps
720p  → 3000kbps
1080p → 6000kbps
```
Use FFmpeg `-map` flags and `EXT-X-STREAM-INF` master playlist.

---

## ─── Security Hardening ───────────────────────────────────────────────────

1. **Signed URLs** — set `SIGNED_URL_TTL=3600` in `.env` to expire stream URLs after 1 hour
2. **Rate limiting** — add `express-rate-limit` on `/api/auth/login`
3. **Helmet.js** — add security headers: `npm install helmet`
4. **HTTPS only** — always run behind Cloudflare Tunnel or Nginx + Let's Encrypt
5. **Disable download** — `oncontextmenu="return false"` on video + DevTools protection

---

## ─── Subtitle Support (Optional) ─────────────────────────────────────────

1. Upload `.vtt` file to R2: `videos/{id}/subtitles_en.vtt`
2. Add to your `<video>` tag:
```html
<track kind="subtitles" src="https://cdn.yourdomain.com/videos/{id}/subtitles_en.vtt"
       srclang="en" label="English" default />
```

---

## ─── Troubleshooting ──────────────────────────────────────────────────────

| Problem | Solution |
|---------|----------|
| Video won't play in browser | Check CORS policy on R2 bucket |
| FFmpeg not found | Install ffmpeg and restart server |
| Telegram download fails | File >20MB: use direct URL source instead |
| Upload to R2 fails | Verify R2_ACCOUNT_ID, keys, and bucket name |
| HLS.js errors | Check browser console; ensure `.m3u8` URL is accessible |
| Seeking is slow | Increase HLS segment length: `-hls_time 10` |
