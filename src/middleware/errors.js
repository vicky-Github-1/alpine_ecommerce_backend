
const notFound = (req, res) => {
  res.status(404).json({
    error: 'Route not found',
  });
};

const errorHandler = (error, req, res, next) => {
  console.error(error);

  // Mongoose validation error
  if (error.name === 'ValidationError') {
    return res.status(400).json({
      error: error.message,
    });
  }

  // Duplicate key error
  if (error.code === 11000) {
    return res.status(409).json({
      error: 'Record already exists',
    });
  }

  // Invalid MongoDB ObjectId
  if (error.name === 'CastError') {
    return res.status(400).json({
      error: 'Invalid ID',
    });
  }

  res.status(error.status || 500).json({
    error: error.status ? error.message : 'Internal server error',
  });
};

module.exports = { errorHandler, notFound };
