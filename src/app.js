const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');

const { errorHandler, notFound } = require('./middleware/errors');

const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const cartRoutes = require('./routes/cart');
const orderRoutes = require('./routes/orders');
const customerRoutes = require("./routes/customerRoutes");
const dashboardRoutes = require("./routes/dashboard");
const app = express();


app.disable('x-powered-by');
app.use(helmet());

const allowedOrigins = [
  process.env.FRONTEND_URL && process.env.FRONTEND_URL.replace(/\/+$/, ''),
  'https://alpineecommercefrontend.vercel.app',
  'https://alpineecommercefrontend-git-main-shubhams-projects-3bcc6470.vercel.app',
  'http://localhost:5173',
].filter(Boolean);


app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error('Not allowed by CORS'));
  },

  credentials: true,

  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'idempotency-key',
  ],
}));


app.use(express.json());
app.use(cookieParser());

// Rate Limiter
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 50, // Maximum 50 requests
  message: {
    error: 'Too many requests. Please try again later.',
  },
});


// Root endpoint
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Alpine Ecommerce API is running',
  });
});


app.get('/api/db-check', (req, res) => {
  res.json({
    readyState: mongoose.connection.readyState,
    database: mongoose.connection.name,
    host: mongoose.connection.host,
  });
});

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/dashboard", dashboardRoutes);

// Error Handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;
