const path = require('node:path');

if (!process.env.RENDER) {
  require('dotenv').config({
    path: path.resolve(__dirname, '..', '.env'),
  });
}

const mongoose = require('mongoose');
const app = require('./app');

const port = process.env.PORT || 4000;

const startServer = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    console.log('MongoDB connected successfully');

    app.listen(port, '0.0.0.0', () => {
      console.log(`Server running on port ${port}`);
    });
  } catch (error) {
    console.error('Server startup failed:', error);
    process.exit(1);
  }
};

startServer();