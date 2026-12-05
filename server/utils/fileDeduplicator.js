const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

function _buildDeduplicatedMeta(buffer, originalFilename = '', prefix = 'file') {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error('Valid Buffer is required for deduplicated file saving');
  }

  // 1. Calculate SHA-256 hash of buffer
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');

  // 2. Extract file extension
  let ext = 'bin';
  if (originalFilename) {
    const parts = originalFilename.split('.');
    if (parts.length > 1) {
      ext = parts.pop().toLowerCase().replace(/[^a-z0-9]/g, '');
    } else if (originalFilename.startsWith('.')) {
      ext = originalFilename.substring(1).toLowerCase().replace(/[^a-z0-9]/g, '');
    } else {
      ext = originalFilename.toLowerCase().replace(/[^a-z0-9]/g, '');
    }
  }

  if (!ext || ext === 'bin') {
    ext = prefix === 'image' ? 'png' : prefix === 'video' ? 'mp4' : prefix === 'audio' ? 'mp3' : 'pdf';
  }

  const cleanPrefix = (prefix || 'file').toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanFilename = `${cleanPrefix}_${hash}.${ext}`;
  const filePath = path.join(uploadsDir, cleanFilename);
  const fileUrl = `/uploads/${cleanFilename}`;
  const cleanOriginalName = originalFilename && originalFilename.includes('.') ? originalFilename : `${prefix || 'Document'}.${ext}`;

  return { hash, cleanFilename, filePath, fileUrl, cleanOriginalName };
}

/**
 * Save file using SHA-256 content hashing to prevent duplicate files on disk.
 * @param {Buffer} buffer File content buffer
 * @param {string} originalFilename Original file name or extension
 * @param {string} prefix Optional file prefix (e.g., 'document', 'image', 'video')
 * @returns {{ fileUrl: string, filePath: string, isExisting: boolean, cleanFilename: string, originalFilename: string }}
 */
function saveDeduplicatedFile(buffer, originalFilename = '', prefix = 'file') {
  const { hash, cleanFilename, filePath, fileUrl, cleanOriginalName } = _buildDeduplicatedMeta(buffer, originalFilename, prefix);

  if (fs.existsSync(filePath)) {
    console.log(`[DEDUPLICATOR] Match found (SHA-256: ${hash.substring(0, 10)}...). Reusing existing file: ${cleanFilename}`);
    return { fileUrl, filePath, isExisting: true, cleanFilename, originalFilename: cleanOriginalName };
  }

  fs.writeFileSync(filePath, buffer);
  console.log(`[DEDUPLICATOR] Saved new unique file to disk (SHA-256: ${hash.substring(0, 10)}...): ${cleanFilename}`);
  return { fileUrl, filePath, isExisting: false, cleanFilename, originalFilename: cleanOriginalName };
}

/**
 * Non-blocking async version of saveDeduplicatedFile using fs.promises.
 */
async function saveDeduplicatedFileAsync(buffer, originalFilename = '', prefix = 'file') {
  const { hash, cleanFilename, filePath, fileUrl, cleanOriginalName } = _buildDeduplicatedMeta(buffer, originalFilename, prefix);

  try {
    await fs.promises.access(filePath, fs.constants.F_OK);
    console.log(`[DEDUPLICATOR] Match found (SHA-256: ${hash.substring(0, 10)}...). Reusing existing file: ${cleanFilename}`);
    return { fileUrl, filePath, isExisting: true, cleanFilename, originalFilename: cleanOriginalName };
  } catch (err) {
    await fs.promises.writeFile(filePath, buffer);
    console.log(`[DEDUPLICATOR] Saved new unique file to disk (SHA-256: ${hash.substring(0, 10)}...): ${cleanFilename}`);
    return { fileUrl, filePath, isExisting: false, cleanFilename, originalFilename: cleanOriginalName };
  }
}

module.exports = {
  saveDeduplicatedFile,
  saveDeduplicatedFileAsync,
  uploadsDir
};
