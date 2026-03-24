const express = require('express');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

const { convertToHLS, getVideoMetadata } = require('../services/ffmpeg');
const { uploadHLSDirectory, getPublicUrl, getSignedStreamUrl, deleteVideoFiles } = require('../services/r2');
const { downloadFromTelegram, downloadFromUrl } = require('../services/telegram');

// ─── In-memory video store (replace with DB in production) ───────────────────
const videos = [];

const TEMP_DIR = path.join(__dirname, '..', 'temp');

// ─── GET /api/videos ──────────────────────────────────────────────────────────
router.get('/', (req, res) => {
  const list = videos.map(v => ({
    id: v.id,
    title: v.title,
    description: v.description,
    thumbnail: v.thumbnail,
    duration: v.duration,
    status: v.status,
    createdAt: v.createdAt,
    m3u8Url: v.m3u8Url,
  }));
  res.json({ videos: list });
});

// ─── GET /api/videos/:id ──────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  const video = videos.find(v => v.id === req.params.id);
  if (!video) return res.status(404).json({ error: 'Video not found' });

  // Use signed URL for private access if SIGNED_URL_TTL is set
  let streamUrl = video.m3u8Url;
  if (process.env.SIGNED_URL_TTL && video.r2Key) {
    try {
      streamUrl = await getSignedStreamUrl(video.r2Key, Number(process.env.SIGNED_URL_TTL));
    } catch (_) {
      // Fall back to public URL
    }
  }

  res.json({ ...video, streamUrl });
});

// ─── POST /api/videos/ingest ──────────────────────────────────────────────────
// Body: { title, description, source: 'telegram'|'url', fileId?, url? }
router.post('/ingest', async (req, res) => {
  const { title, description, source, fileId, url } = req.body;

  if (!title) return res.status(400).json({ error: 'Title is required' });
  if (source === 'telegram' && !fileId) return res.status(400).json({ error: 'fileId required for telegram source' });
  if (source === 'url' && !url) return res.status(400).json({ error: 'url required for url source' });

  const videoId = uuidv4();
  const videoRecord = {
    id: videoId,
    title,
    description: description || '',
    status: 'downloading',
    createdAt: new Date().toISOString(),
    m3u8Url: null,
    r2Key: `videos/${videoId}/index.m3u8`,
    duration: null,
    thumbnail: null,
    source,
  };

  videos.push(videoRecord);
  res.status(202).json({ videoId, message: 'Processing started', status: 'downloading' });

  // ── Async pipeline ──────────────────────────────────────────────────────────
  (async () => {
    const workDir = path.join(TEMP_DIR, videoId);
    const hlsDir = path.join(workDir, 'hls');

    try {
      fs.mkdirSync(workDir, { recursive: true });

      // 1. Download
      let localVideoPath;
      if (source === 'telegram') {
        localVideoPath = await downloadFromTelegram(fileId, workDir);
      } else {
        localVideoPath = await downloadFromUrl(url, workDir);
      }
      videoRecord.status = 'converting';

      // 2. Get metadata
      try {
        const meta = await getVideoMetadata(localVideoPath);
        videoRecord.duration = meta.duration;
        videoRecord.resolution = `${meta.width}x${meta.height}`;
      } catch (_) {}

      // 3. Convert to HLS
      await convertToHLS(localVideoPath, hlsDir);
      videoRecord.status = 'uploading';

      // 4. Upload to R2
      const uploads = await uploadHLSDirectory(hlsDir, videoId);
      const m3u8Upload = uploads.find(u => u.file === 'index.m3u8');
      videoRecord.m3u8Url = m3u8Upload?.url || getPublicUrl(`videos/${videoId}/index.m3u8`);
      videoRecord.status = 'ready';

      console.log(`[Pipeline] Video ${videoId} ready: ${videoRecord.m3u8Url}`);
    } catch (err) {
      videoRecord.status = 'error';
      videoRecord.error = err.message;
      console.error(`[Pipeline] Error for ${videoId}:`, err.message);
    } finally {
      // Cleanup temp files
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch (_) {}
    }
  })();
});

// ─── GET /api/videos/:id/status ───────────────────────────────────────────────
router.get('/:id/status', (req, res) => {
  const video = videos.find(v => v.id === req.params.id);
  if (!video) return res.status(404).json({ error: 'Video not found' });
  res.json({ id: video.id, status: video.status, error: video.error, m3u8Url: video.m3u8Url });
});

// ─── DELETE /api/videos/:id ───────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  const idx = videos.findIndex(v => v.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Video not found' });

  const [video] = videos.splice(idx, 1);

  try {
    await deleteVideoFiles(video.id);
  } catch (err) {
    console.error('[R2] Delete error:', err.message);
  }

  res.json({ message: 'Video deleted' });
});

// ─── PATCH /api/videos/:id ────────────────────────────────────────────────────
router.patch('/:id', (req, res) => {
  const video = videos.find(v => v.id === req.params.id);
  if (!video) return res.status(404).json({ error: 'Video not found' });
  const { title, description } = req.body;
  if (title) video.title = title;
  if (description !== undefined) video.description = description;
  res.json(video);
});

module.exports = router;
