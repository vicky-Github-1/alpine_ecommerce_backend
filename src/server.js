
const path = require('node:path');

if (!process.env.VERCEL) {
  require('dotenv').config({
    path: path.resolve(__dirname, '..', '.env'),
  });
}

const dns = require('node:dns').promises;
const mongoose = require('mongoose');
const app = require('./app');

const port = Number(process.env.PORT) || 4000;

let connectionPromise = null;

// MongoDB DNS diagnostic
const checkMongoDNS = async () => {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI is missing');
    }

    const uri = process.env.MONGODB_URI;

    const hostname = new URL(
      uri.replace('mongodb+srv://', 'https://')
    ).hostname;

    console.log('MongoDB hostname:', hostname);

    const records = await dns.resolveSrv(
      `_mongodb._tcp.${hostname}`
    );

    console.log('MongoDB SRV records resolved:', records.length);

    return records;
  } catch (error) {
    console.error('MongoDB DNS error:', error.name, error.message);
    throw error;
  }
};

// MongoDB connection
const connectDB = async () => {
  console.log('MONGODB_URI exists:', Boolean(process.env.MONGODB_URI));
  console.log('MongoDB state before:', mongoose.connection.readyState);

  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured');
  }

  if (mongoose.connection.readyState === 1) {
    console.log('MongoDB already connected');
    return mongoose.connection;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(
      process.env.MONGODB_URI,
      {
        serverSelectionTimeoutMS: 15000,
        connectTimeoutMS: 15000,
        maxPoolSize: 10,
      }
    )
      .then((connection) => {
        console.log('MongoDB connected successfully');
        console.log('MongoDB state after:', mongoose.connection.readyState);
        console.log('Database:', mongoose.connection.name);

        return connection;
      })
      .catch((error) => {
        connectionPromise = null;

        console.error('MongoDB actual error:', error.name);
        console.error('MongoDB error message:', error.message);
        console.error('MongoDB error code:', error.code);

        throw error;
      });
  }

  await connectionPromise;

  return mongoose.connection;
};

// Vercel serverless handler
if (process.env.VERCEL) {
  module.exports = async (req, res) => {
    console.log('VERCEL HANDLER STARTED');
    console.log('Request URL:', req.url);

    try {
      await checkMongoDNS();
      await connectDB();

      console.log(
        'Final MongoDB readyState:',
        mongoose.connection.readyState
      );

      return app(req, res);
    } catch (error) {
      console.error('DATABASE CONNECTION FAILED:', error);

      return res.status(503).json({
        success: false,
        error: error.name,
        message: error.message,
        databaseState: mongoose.connection.readyState,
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
