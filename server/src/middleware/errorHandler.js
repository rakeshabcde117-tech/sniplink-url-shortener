export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Route not found.' });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  if (status >= 500) console.error('[api] request failed:', error);

  res.status(status).json({
    error: status >= 500 && process.env.NODE_ENV === 'production'
      ? 'Something went wrong. Please try again.'
      : (error.message || 'Unexpected server error.'),
    ...(error.details ? { details: error.details } : {})
  });
}
