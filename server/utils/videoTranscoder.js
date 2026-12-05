const { exec } = require('child_process');
const util = require('util');
const fs = require('fs');
const execPromise = util.promisify(exec);

/**
 * Checks if a video is encoded in H.264. If not, transcodes it to H.264/AAC.
 * @param {string} filePath - Absolute path to the video file
 * @returns {Promise<boolean>} - Returns true if transcoded or already H.264, false on error
 */
async function ensureH264Video(filePath) {
  try {
    console.log(`[VIDEO TRANSCODER] Checking codecs for: ${filePath}`);
    const { stdout: probeOut } = await execPromise(
      `ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 "${filePath}"`
    );
    const codec = probeOut.trim().toLowerCase();
    console.log(`[VIDEO TRANSCODER] Video codec detected: ${codec}`);

    if (codec !== 'h264') {
      console.log(`[VIDEO TRANSCODER] Non-H.264 video codec (${codec}) detected. Re-encoding to H.264/AAC...`);
      // We will create a temporary output file path
      const ext = filePath.split('.').pop();
      const tempOutputPath = filePath.replace(`.${ext}`, `_transcoded.${ext}`);
      
      // Run ffmpeg to transcode video to H.264 and audio to AAC
      // -movflags +faststart moves moov atom to the beginning of the file
      await execPromise(
        `ffmpeg -y -i "${filePath}" -c:v libx264 -profile:v high -level:v 4.0 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart "${tempOutputPath}"`
      );
      
      // Replace original file with the transcoded one
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      fs.renameSync(tempOutputPath, filePath);
      console.log(`[VIDEO TRANSCODER] Successfully transcoded video to H.264/AAC and replaced original file!`);
      return true;
    } else {
      console.log(`[VIDEO TRANSCODER] Video is already H.264. No transcoding needed.`);
      return true;
    }
  } catch (err) {
    console.error(`[VIDEO TRANSCODER] Error processing video:`, err.message);
    return false;
  }
}

module.exports = { ensureH264Video };
