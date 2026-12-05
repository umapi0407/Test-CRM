const multer = require('multer');
const path = require('path');
const { saveDeduplicatedFileAsync } = require('../utils/fileDeduplicator');

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.ico', '.webp', '.pdf', '.docx', '.xlsx', '.csv', '.pptx'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB limit

// Use memory storage for SHA-256 deduplication before writing to disk
const storage = multer.memoryStorage();

const teamMulter = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      const err = new Error('FORBIDDEN_EXTENSION');
      return cb(err, false);
    }
    cb(null, true);
  }
});

const teamUploadMiddleware = (req, res, next) => {
  teamMulter.single('file')(req, res, async (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(403).json({
          error: '403 Forbidden: File size exceeds the 5 MB limit allowed for team chats.'
        });
      }
      if (err.message === 'FORBIDDEN_EXTENSION') {
        return res.status(403).json({
          error: '403 Forbidden: Restricted file extension. Allowed extensions: .jpg, .jpeg, .png, .ico, .webp, .pdf, .docx, .xlsx, .csv, .pptx'
        });
      }
      return res.status(403).json({
        error: `403 Forbidden: ${err.message}`
      });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Safety check extension & size
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return res.status(403).json({
        error: '403 Forbidden: Restricted file extension. Allowed extensions: .jpg, .jpeg, .png, .ico, .webp, .pdf, .docx, .xlsx, .csv, .pptx'
      });
    }
    if (req.file.size > MAX_FILE_SIZE) {
      return res.status(403).json({
        error: '403 Forbidden: File size exceeds the 5 MB limit allowed for team chats.'
      });
    }

    // Perform SHA-256 deduplication
    try {
      const isImg = ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.ico' || ext === '.webp';
      const prefix = isImg ? 'image' : 'document';
      const deduplicated = await saveDeduplicatedFileAsync(req.file.buffer, req.file.originalname, prefix);
      
      req.deduplicatedFile = deduplicated;
      next();
    } catch (dedupErr) {
      return res.status(500).json({ error: `Deduplication failed: ${dedupErr.message}` });
    }
  });
};

module.exports = teamUploadMiddleware;
