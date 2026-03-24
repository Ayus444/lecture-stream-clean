const axios = require('axios');
const fs = require('fs');
const path = require('path');

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TG_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const TG_FILE_API = `https://api.telegram.org/file/bot${BOT_TOKEN}`;

/**
 * Get Telegram file path from file_id
 */
async function getTelegramFilePath(fileId) {
  const res = await axios.get(`${TG_API}/getFile`, { params: { file_id: fileId } });
  if (!res.data.ok) throw new Error('Telegram API error: ' + res.data.description);
  return res.data.result.file_path;
}

/**
 * Download a file from Telegram using file_id
 * Returns local temp file path
 */
async function downloadFromTelegram(fileId, destDir) {
  fs.mkdirSync(destDir, { recursive: true });

  const filePath = await getTelegramFilePath(fileId);
  const ext = path.extname(filePath) || '.mp4';
  const localPath = path.join(destDir, `tg_${fileId}${ext}`);

  const url = `${TG_FILE_API}/${filePath}`;
  const response = await axios({ url, method: 'GET', responseType: 'stream' });

  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(localPath);
    response.data.pipe(writer);
    writer.on('finish', resolve);
    writer.on('error', reject);
  });

  console.log(`[Telegram] Downloaded to: ${localPath}`);
  return localPath;
}

/**
 * Download a file from any public URL
 */
async function downloadFromUrl(url, destDir) {
  fs.mkdirSync(destDir, { recursive: true });

  const urlPath = new URL(url).pathname;
  const ext = path.extname(urlPath) || '.mp4';
  const localPath = path.join(destDir, `url_${Date.now()}${ext}`);

  const response = await axios({ url, method: 'GET', responseType: 'stream' });

  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(localPath);
    response.data.pipe(writer);
    writer.on('finish', resolve);
    writer.on('error', reject);
  });

  console.log(`[URL] Downloaded to: ${localPath}`);
  return localPath;
}

module.exports = { downloadFromTelegram, downloadFromUrl, getTelegramFilePath };
