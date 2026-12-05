const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Set up disk storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    // Generate a unique, safe filename
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    const uniqueFilename = `${Date.now()}_${cleanName}`;
    cb(null, uniqueFilename);
  }
});

// Allowed file types filter (Images, Documents, Videos, Audios)
const fileFilter = (req, file, cb) => {
  const allowedExtensions = [
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.txt', '.csv',
    '.png', '.jpg', '.jpeg', '.webp',
    '.mp4', '.3gp', '.mov',
    '.mp3', '.ogg', '.aac', '.m4a', '.wav', '.amr'
  ];
  const allowedMimeTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/csv',
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'video/mp4',
    'video/3gpp',
    'video/quicktime',
    'audio/mpeg',
    'audio/mp3',
    'audio/ogg',
    'audio/aac',
    'audio/mp4',
    'audio/x-m4a',
    'audio/wav',
    'audio/amr'
  ];

  const ext = path.extname(file.originalname).toLowerCase();
  const isExtensionAllowed = allowedExtensions.includes(ext);
  const isMimeTypeAllowed = allowedMimeTypes.includes(file.mimetype) || file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/') || file.mimetype.startsWith('audio/');

  if (isExtensionAllowed || isMimeTypeAllowed) {
    cb(null, true);
  } else {
    const error = new Error('Invalid file type. Supported formats: PDF, DOC, DOCX, XLS, XLSX, PNG, JPG, WEBP, MP4, 3GP, MP3, OGG, AAC, M4A, WAV.');
    error.statusCode = 400;
    cb(error, false);
  }
};

// Multer upload config
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 200 * 1024 * 1024 // 200 MB limit
  },
  fileFilter: fileFilter
});

module.exports = upload;
