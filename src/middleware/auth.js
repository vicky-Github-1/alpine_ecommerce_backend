
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const COOKIE_NAME = 'shop_token';
const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? 'none' : (process.env.COOKIE_SAME_SITE || 'lax'),
  path: '/',
};

// Verify JWT and authenticate user
const authenticate = async (req, res, next) => {
  try {
    const token = req.cookies[COOKIE_NAME];

    if (!token) {
      return res.status(401).json({
        error: 'Please login first',
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        error: 'User not found',
      });
    }

    req.user = user;

    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' ||
        error.name === 'TokenExpiredError') {
      return res.status(401).json({
        error: 'Invalid or expired token',
      });
    }

    next(error);
  }
};

// Check user role
const requireRole = (role) => {
  return (req, res, next) => {
    if (req.user.role !== role) {
      return res.status(403).json({
        error: 'Access denied',
      });
    }

    next();
  };
};

// Generate JWT and store in cookie
const issueAuthCookie = (res, user) => {
  const token = jwt.sign(
    { id: user._id },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );

  res.cookie(COOKIE_NAME, token, {
    ...COOKIE_OPTIONS,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

// Clear cookie on logout
const clearAuthCookie = (res) => {
  res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
};

// Return safe user details
const publicUser = (user) => {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    savedAddresses: user.savedAddresses || [],
  };
};

module.exports = {
  authenticate,
  requireRole,
  issueAuthCookie,
  clearAuthCookie,
  publicUser,
};
