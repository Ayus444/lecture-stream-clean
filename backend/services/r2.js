const { S3Client, PutObjectCommand, DeleteObjectsCommand, ListObjectsV2Command, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const fs = require('fs');
const path = require('path');
const mime = require('mime-types') || { lookup: (f) => 'application/octet-stream' };

const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

const BUCKET = process.env.R2_BUCKET_NAME || 'lecture-videos';
const PUBLIC_URL = process.env.R2_PUBLIC_URL;

/**
 * Upload a single file to R2
 */
async function uploadFile(localPath, r2Key) {
  const fileStream = fs.createReadStream(localPath);
  const ext = path.extname(localPath).toLowerCase();

  const contentTypeMap = {
    '.m3u8': 'application/vnd.apple.mpegurl',
    '.ts':   'video/mp2t',
    '.mp4':  'video/mp4',
    '.vtt':  'text/vtt',
  };

  const contentType = contentTypeMap[ext] || 'application/octet-stream';

  await r2Client.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: r2Key,
    Body: fileStream,
    ContentType: contentType,
    CacheControl: ext === '.m3u8' ? 'no-cache' : 'public, max-age=31536000',
  }));

  return getPublicUrl(r2Key);
}

/**
 * Upload all HLS files in a directory
 */
async function uploadHLSDirectory(localDir, videoId) {
  const files = fs.readdirSync(localDir);
  const uploads = [];

  for (const file of files) {
    const localPath = path.join(localDir, file);
    const r2Key = `videos/${videoId}/${file}`;
    const url = await uploadFile(localPath, r2Key);
    uploads.push({ file, r2Key, url });
    console.log(`[R2] Uploaded: ${r2Key}`);
  }

  return uploads;
}

/**
 * Get public CDN URL for a key
 */
function getPublicUrl(r2Key) {
  return `${PUBLIC_URL}/${r2Key}`;
}

/**
 * Generate a signed (private) URL for a key
 */
async function getSignedStreamUrl(r2Key, ttlSeconds = 3600) {
  const command = new GetObjectCommand({ Bucket: BUCKET, Key: r2Key });
  return getSignedUrl(r2Client, command, { expiresIn: ttlSeconds });
}

/**
 * Delete all objects under a video prefix
 */
async function deleteVideoFiles(videoId) {
  const prefix = `videos/${videoId}/`;
  const listed = await r2Client.send(new ListObjectsV2Command({
    Bucket: BUCKET,
    Prefix: prefix,
  }));

  if (!listed.Contents || listed.Contents.length === 0) return;

  await r2Client.send(new DeleteObjectsCommand({
    Bucket: BUCKET,
    Delete: { Objects: listed.Contents.map(o => ({ Key: o.Key })) },
  }));

  console.log(`[R2] Deleted ${listed.Contents.length} objects for video ${videoId}`);
}

module.exports = { uploadFile, uploadHLSDirectory, getPublicUrl, getSignedStreamUrl, deleteVideoFiles };
