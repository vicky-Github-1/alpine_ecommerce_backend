
const path = require('node:path');

if (!process.env.VERCEL) {
  require('dotenv').config({
    path: path.resolve(__dirname, '..', '.env'),
  });
}

const mongoose = require('mongoose');
const app = require('./app');

const port = Number(process.env.PORT) || 4000;

let connectionPromise = null;

const connectDB = async () => {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured');
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(
      process.env.MONGODB_URI,
      {
        serverSelectionTimeoutMS: 10000,
      }
    ).catch((error) => {
      connectionPromise = null;
      throw error;
    });
  }

  await connectionPromise;

  return mongoose.connection;
};

// Vercel serverless handler
if (process.env.VERCEL) {
  module.exports = async (req, res) => {
    try {
      await connectDB();
      return app(req, res);
    } catch (error) {
      console.error('MongoDB connection failed:', error);

      return res.status(503).json({
        error: 'Database connection unavailable',
      });
    }
  };
} else {
  // Local development server
  const startServer = async () => {
    try {
      await connectDB();

      console.log('MongoDB connected successfully');

      app.listen(port, () => {
        console.log(`Shop API listening on port ${port}`);
      });
    } catch (error) {
      console.error('Backend startup failed:', error);
      process.exit(1);
    }
  };

  startServer();
}
