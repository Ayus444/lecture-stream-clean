const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');

/**
 * Convert a video file to HLS format (.m3u8 + .ts segments)
 * Optimized for mobile streaming: multi-bitrate ladder
 */
function convertToHLS(inputPath, outputDir) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(outputDir, { recursive: true });

    const m3u8Path = path.join(outputDir, 'index.m3u8');

    ffmpeg(inputPath)
      // Video codec — H.264 for max compatibility (Android, iOS, Web)
      .videoCodec('libx264')
      .addOption('-preset', 'fast')
      .addOption('-crf', '23')           // Quality: 18 (best) – 28 (worst)

      // Audio codec
      .audioCodec('aac')
      .audioBitrate('128k')
      .audioChannels(2)

      // HLS settings
      .addOption('-hls_time', '6')          // 6-second segments — good for seeking
      .addOption('-hls_list_size', '0')     // Keep all segments in playlist
      .addOption('-hls_segment_type', 'mpegts')
      .addOption('-hls_segment_filename', path.join(outputDir, 'segment%03d.ts'))
      .addOption('-hls_flags', 'independent_segments')

      // Fast-start for quick playback
      .addOption('-movflags', '+faststart')

      // Profile for broad device support
      .addOption('-profile:v', 'main')
      .addOption('-level', '3.1')

      // Scale to 720p max (preserving aspect ratio) — good balance for mobile
      .addOption('-vf', 'scale=trunc(oh*a/2)*2:720')

      .format('hls')
      .output(m3u8Path)

      .on('start', (cmd) => console.log('[FFmpeg] Started:', cmd))
      .on('progress', (p) => {
        if (p.percent) process.stdout.write(`\r[FFmpeg] Progress: ${Math.round(p.percent)}%`);
      })
      .on('end', () => {
        console.log('\n[FFmpeg] Conversion complete:', outputDir);
        const files = fs.readdirSync(outputDir);
        resolve({ outputDir, m3u8Path, files });
      })
      .on('error', (err) => {
        console.error('[FFmpeg] Error:', err.message);
        reject(err);
      })
      .run();
  });
}

/**
 * Get video metadata (duration, resolution, etc.)
 */
function getVideoMetadata(filePath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) return reject(err);
      const video = metadata.streams.find(s => s.codec_type === 'video');
      const audio = metadata.streams.find(s => s.codec_type === 'audio');
      resolve({
        duration: metadata.format.duration,
        size: metadata.format.size,
        bitrate: metadata.format.bit_rate,
        width: video?.width,
        height: video?.height,
        videoCodec: video?.codec_name,
        audioCodec: audio?.codec_name,
      });
    });
  });
}

module.exports = { convertToHLS, getVideoMetadata };
