const multer = require('multer');
const sharp = require('sharp');
const env = require('../config/env');
const { ApiError, invalid } = require('../utils/errors');

const maxFile = 10 * 1024 * 1024;
const formats = new Map([
  ['image/jpg', 'jpeg'], ['image/jpeg', 'jpeg'], ['image/png', 'png'],
  ['image/webp', 'webp'], ['image/gif', 'gif'],
]);
const invalidFile = () => new ApiError(415, 'INVALID_IMAGE', 'Choose a valid JPEG, PNG, GIF or WebP image.');
let active = 0;

function gate(req, res, next) {
  if (!req.is('multipart/form-data')) throw invalidFile();
  const size = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(size)) throw new ApiError(411, 'LENGTH_REQUIRED', 'Upload length is required.');
  if (size > maxFile + 65536) throw new ApiError(413, 'TOO_LARGE', 'Maximum image size is 10 MiB.');
  if (active >= env.maxUploads) throw new ApiError(503, 'BUSY', 'Scanners are busy. Please retry shortly.');
  active++;
  // A 202 response can finish before its scan. Hold the slot until that work settles.
  const release = () => {
    res.off('finish', release);
    res.off('close', release);
    if (res.locals.scanTask) res.locals.scanTask.then(() => active--, () => active--);
    else active--;
  };
  res.once('finish', release);
  res.once('close', release);
  next();
}

const parse = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxFile, fieldSize: 400, fields: 1, files: 1, parts: 2,
    fieldNameSize: 16, fieldNestingDepth: 0, fieldArrayIndexLimit: 0 },
  fileFilter: (req, file, done) => formats.has(file.mimetype) ? done(null, true) : done(invalidFile()),
}).single('image');

function upload(req, res, next) {
  parse(req, res, error => {
    if (error) return next(error instanceof multer.MulterError ? error : error instanceof ApiError
      ? error : invalid('Invalid multipart upload.'));
    next();
  });
}

async function validateImage(req, res, next) {
  if (!req.file) throw invalid('Choose an image.');
  if (req.file.size > maxFile) throw new ApiError(413, 'TOO_LARGE', 'Maximum image size is 10 MiB.');
  if (Object.keys(req.body).some(key => key !== 'title') ||
      (req.body.title !== undefined && typeof req.body.title !== 'string')) {
    throw invalid('Use one text title.');
  }
  req.scanTitle = req.body.title?.trim() || 'Untitled Scan';
  if (req.scanTitle.length > 100) throw invalid('Use a title of at most 100 characters.');
  try {
    const image = sharp(req.file.buffer, { limitInputPixels: 24000000, failOn: 'error' });
    const { format, width, height, pages = 1, exif } = await image.metadata();
    if (formats.get(req.file.mimetype) !== format || width * height * pages > 24000000) throw invalidFile();
    req.imageExtension = format === 'jpeg' ? 'jpg' : format;
    // Report presence only. EXIF can contain precise coordinates and device identifiers.
    req.fileInfo = { format, width, height, frames: pages, exifPresent: Boolean(exif?.length) };
    if (req.user) {
      req.thumbnail = (await image.rotate().resize(120, 120).jpeg({ quality: 45 }).toBuffer()).toString('base64');
    } else {
      // Verify that guest media decodes without retaining a preview.
      await image.resize(1, 1).raw().toBuffer();
    }
  } catch {
    throw new ApiError(415, 'INVALID_IMAGE', 'Use a valid matching image format, up to 24 megapixels across frames.');
  }
  next();
}

module.exports = { gate, upload, validateImage };
