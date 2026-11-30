// Express 5 forwards rejected promises from async handlers to error middleware.
// This wrapper is retained for clarity and for handlers shared with older Express patterns.
export const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
