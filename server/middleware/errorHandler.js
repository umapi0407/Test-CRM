const logger = require('../utils/logger');

const errorHandler = (err, req, res, next) => {
  // Gracefully handle body-parser JSON SyntaxError
  if (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err) {
    logger.warn(`[BAD_REQUEST] Invalid JSON payload from ${req.ip} on ${req.method} ${req.url}: ${err.message}`);
    return res.status(400).json({
      success: false,
      code: 'INVALID_JSON_BODY',
      error: `Invalid JSON payload in request body: ${err.message}. Please verify that your JSON is properly formatted with double quotes.`
    });
  }

  logger.error(`${req.method} ${req.url} - Error: ${err.message}`, err.stack);
  
  const statusCode = err.statusCode || err.status || 500;
  res.status(statusCode).json({
    success: false,
    error: err.message || 'Internal Server Error'
  });
};

module.exports = errorHandler;
