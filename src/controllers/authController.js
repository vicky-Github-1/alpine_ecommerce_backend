const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { clearAuthCookie, issueAuthCookie, publicUser } = require('../middleware/auth');
const {
  httpError,
  validateCredentials,
  validatePhoneNumber,
  validateSavedAddresses,
} = require('../utils/validation');

exports.register = async (req, res) => {
  const { email, password, name } = validateCredentials(req.body, true);

  const existingUser = await User.findOne({ email });

  if (existingUser) {
    throw httpError(409, 'Email already registered');
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  const user = await User.create({
    name,
    email,
    password: hashedPassword,
    role: 'customer',
  });

  issueAuthCookie(res, user);

  res.status(201).json({ user: publicUser(user) });
};

exports.login = async (req, res) => {
  const { email, password } = validateCredentials(req.body);

  const user = await User.findOne({ email }).select('+password');

  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw httpError(401, 'Invalid email or password');
  }

  issueAuthCookie(res, user);

  res.json({ user: publicUser(user) });
};

exports.logout = (req, res) => {
  clearAuthCookie(res);
  res.json({ message: 'Logged out' });
};

exports.me = (req, res) => {
  res.json({ user: publicUser(req.user) });
};

exports.saveAddresses = async (req, res) => {
  const savedAddresses = validateSavedAddresses(req.body && req.body.addresses);
  req.user.savedAddresses = savedAddresses;
  await req.user.save();
  res.json({ addresses: req.user.savedAddresses });
};

exports.updatePhone = async (req, res) => {
  req.user.phone = validatePhoneNumber(req.body && req.body.phone);
  await req.user.save();
  res.json({ user: publicUser(req.user) });
};
