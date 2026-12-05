const { exec } = require('child_process');
const util = require('util');
const fs = require('fs');
const path = require('path');
const execPromise = util.promisify(exec);

/**
 * Ensures an audio file is in MP3 format for 100% web browser compatibility.
 * Converts OGG, Opus, AMR, MPEG, WAV audio to MP3 using system FFmpeg.
 * 
 * @param {string} filePath - Absolute path to the audio file
 * @returns {Promise<{ success: boolean, newFilePath: string }>} - Returns updated path and status
 */
async function ensureMp3Audio(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      return { success: false, newFilePath: filePath };
    }

    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    
    // If already mp3, no transcoding needed
    if (ext === 'mp3') {
      console.log(`[AUDIO TRANSCODER] Audio is already MP3: ${filePath}`);
      return { success: true, newFilePath: filePath };
    }

    console.log(`[AUDIO TRANSCODER] Transcoding audio file (${ext}) to MP3: ${filePath}`);

    const dir = path.dirname(filePath);
    const basename = path.basename(filePath, path.extname(filePath));
    const targetMp3Path = path.join(dir, `${basename}.mp3`);

    // Run ffmpeg command to convert audio to mp3 (libmp3lame or default mp3 encoder)
    // -y overrides destination if exists, -ac 2 sets stereo, -b:a 128k sets bitrate
    await execPromise(
      `ffmpeg -y -i "${filePath}" -codec:a libmp3lame -b:a 128k "${targetMp3Path}"`
    );

    // Verify converted file exists and has content
    if (fs.existsSync(targetMp3Path) && fs.statSync(targetMp3Path).size > 0) {
      console.log(`[AUDIO TRANSCODER] Successfully converted to MP3: ${targetMp3Path}`);
      
      // Delete old non-mp3 file if different path
      if (filePath !== targetMp3Path && fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch (e) {
          console.error(`[AUDIO TRANSCODER] Failed to delete original file:`, e.message);
        }
      }
      return { success: true, newFilePath: targetMp3Path };
    } else {
      console.warn(`[AUDIO TRANSCODER] FFmpeg completed but target file was not created or empty.`);
      return { success: false, newFilePath: filePath };
    }
  } catch (err) {
    console.error(`[AUDIO TRANSCODER] Error transcoding audio file to MP3:`, err.message);
    return { success: false, newFilePath: filePath };
  }
}

module.exports = { ensureMp3Audio };
