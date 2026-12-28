class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function invalid(message) {
  return new ApiError(400, 'INVALID_INPUT', message);
}

function publicError(error) {
  let problem = error;
  if (error.name === 'MulterError' || error.type === 'entity.too.large') {
    const size = ['LIMIT_FILE_SIZE', 'LIMIT_FIELD_VALUE'].includes(error.code) ||
      error.type === 'entity.too.large';
    problem = size ? new ApiError(413, 'TOO_LARGE', 'Upload one image up to 10 MiB and a short title.')
      : invalid('Send one image and at most one title.');
  } else if (error.type === 'encoding.unsupported' || error.type === 'charset.unsupported') {
    problem = new ApiError(415, 'ENCODING_UNSUPPORTED', 'Use uncompressed UTF-8 JSON.');
  } else if (error.name === 'TimeoutError' || error.name === 'AbortError') {
    problem = new ApiError(504, 'REQUEST_TIMEOUT', 'Request timed out. Please retry.');
  } else if (error instanceof URIError || error.type === 'request.size.invalid') {
    problem = invalid('Malformed request.');
  } else if (error.type === 'entity.parse.failed') {
    problem = invalid('Malformed JSON.');
  } else if (error.name === 'ValidationError' || error.name === 'CastError') {
    problem = invalid('Invalid data.');
  } else if (/^(Mongo|Mongoose)/.test(error.name)) {
    problem = new ApiError(503, 'DATABASE_UNAVAILABLE', 'Service temporarily unavailable. Please retry.');
  }
  if (!(problem instanceof ApiError)) {
    problem = new ApiError(500, 'INTERNAL_ERROR', 'Unexpected server error. Please retry.');
  }
  return problem;
}

function respondError(error, req, res, next) {
  if (res.headersSent) return next(error);
  const problem = publicError(error);
  if (problem.status >= 500) {
    console.error(JSON.stringify({ requestId: req.id, code: problem.code, type: error.name }));
  }
  return res.status(problem.status).json({ code: problem.code, message: problem.message, requestId: req.id });
}

module.exports = { ApiError, invalid, publicError, respondError };
