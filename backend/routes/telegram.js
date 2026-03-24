const express = require('express');
const router = express.Router();

// This route lets you trigger video ingestion via the Telegram bot webhook
// Set webhook with: https://api.telegram.org/bot{TOKEN}/setWebhook?url=https://yourserver.com/api/telegram/webhook

const pendingIngestMap = {}; // fileId => { title, etc. }

// POST /api/telegram/webhook  (no auth — called by Telegram)
// Note: Mount this WITHOUT authenticateToken in server.js if needed
router.post('/webhook', express.json(), async (req, res) => {
  const update = req.body;
  res.sendStatus(200); // Always ACK immediately

  try {
    const msg = update.message || update.channel_post;
    if (!msg) return;

    const chatId = msg.chat.id;

    // If message has a video or document
    if (msg.video || msg.document) {
      const file = msg.video || msg.document;
      const fileId = file.file_id;
      const caption = msg.caption || `Lecture ${Date.now()}`;

      console.log(`[Telegram Bot] Received video file_id: ${fileId}, caption: ${caption}`);

      // Auto-trigger ingest
      // In production, queue this job instead
      const axios = require('axios');
      try {
        await axios.post(`http://localhost:${process.env.PORT || 4000}/api/videos/ingest`, {
          title: caption,
          source: 'telegram',
          fileId,
        }, {
          headers: { Authorization: `Bearer ${process.env.BOT_INTERNAL_TOKEN || ''}` },
        });
      } catch (e) {
        console.error('[Bot] Ingest trigger failed:', e.message);
      }
    }
  } catch (err) {
    console.error('[Telegram Webhook] Error:', err.message);
  }
});

// POST /api/telegram/ingest  (authenticated — called from frontend or admin)
router.post('/ingest', async (req, res) => {
  const { fileId, title, description } = req.body;
  if (!fileId) return res.status(400).json({ error: 'fileId required' });

  // Delegate to video route logic
  req.body = { title: title || `Lecture ${Date.now()}`, description, source: 'telegram', fileId };
  return require('./videos').handle?.(req, res) || res.json({ queued: true });
});

module.exports = router;
