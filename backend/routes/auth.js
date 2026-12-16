const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { authenticate, authorizeRoles, recordAudit, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const user = await User.findOne({
      $or: [{ username: username.toLowerCase().trim() }, { email: username.toLowerCase().trim() }]
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const valid = await user.comparePassword(password);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (user.approvalStatus === 'pending') {
      return res.status(403).json({ error: 'Your account is waiting for admin approval.' });
    }

    if (user.approvalStatus === 'rejected' || !user.isActive) {
      return res.status(403).json({ error: 'This account is not active. Please contact your admin.' });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = jwt.sign(
      { id: user._id, username: user.username, role: user.role, fullName: user.fullName },
      JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    await recordAudit({ user: { id: user._id, username: user.username, role: user.role }, ip: req.ip }, 'LOGIN', 'User', user._id);

    res.json({
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: user.role
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { username, email, password, fullName, role } = req.body;
    if (!username || !email || !password || !fullName) {
      return res.status(400).json({ error: 'Full name, username, email, and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    const cleanUsername = String(username).toLowerCase().trim();
    const cleanEmail = String(email).toLowerCase().trim();
    const existing = await User.findOne({ $or: [{ username: cleanUsername }, { email: cleanEmail }] });
    if (existing) {
      if (existing.username === cleanUsername && existing.email === cleanEmail) {
        return res.status(409).json({ error: 'Both username and email are already registered. Please sign in.' });
      }
      if (existing.username === cleanUsername) {
        return res.status(409).json({ error: `Username "${cleanUsername}" is already taken. Please sign in or choose another username.` });
      }
      return res.status(409).json({ error: `Email "${cleanEmail}" is already registered. Please sign in.` });
    }
    const requestedRole = role === 'admin' ? 'admin' : 'operator';
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await User.create({
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      fullName: String(fullName).trim(),
      role: 'operator',
      requestedRole,
      approvalStatus: 'pending',
      isActive: false
    });
    await recordAudit({ user: { id: created._id, username: created.username, role: created.role }, ip: req.ip }, 'REGISTER_PENDING', 'User', created._id, { requestedRole });
    res.status(201).json({
      pending: true,
      message: 'Request sent. You can sign in after an admin approves your account.'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/reset-password (disabled)
router.post('/reset-password', (req, res) => {
  return res.status(403).json({ error: 'Please ask your admin to set a new password for you.' });
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  const user = await User.findById(req.user.id).select('-passwordHash');
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user });
});

// GET /api/auth/users (Admin only)
router.get('/users', authenticate, authorizeRoles('admin'), async (req, res) => {
  const users = await User.find({}).select('-passwordHash').sort({ createdAt: -1 });
  res.json({ users });
});

// POST /api/auth/users (Admin only)
router.post('/users', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const { username, email, password, fullName, role } = req.body;
    if (!username || !email || !password || !fullName) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    const existing = await User.findOne({ $or: [{ username: username.toLowerCase() }, { email: email.toLowerCase() }] });
    if (existing) {
      return res.status(409).json({ error: 'Username or email already exists' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await User.create({
      username: username.toLowerCase().trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      fullName,
      role: ['admin', 'operator', 'readonly'].includes(role) ? role : 'operator'
    });
    await recordAudit(req, 'CREATE_USER', 'User', created._id, { username: created.username, role: created.role });
    res.status(201).json({
      user: { id: created._id, username: created.username, email: created.email, fullName: created.fullName, role: created.role, isActive: created.isActive }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/auth/users/:id (Admin only)
router.patch('/users/:id', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const { role, isActive, fullName, password, approvalStatus } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const isSelf = String(user._id) === String(req.user.id);
    if (isSelf) {
      if (isActive === false || approvalStatus === 'rejected' || (role && role !== user.role)) {
        return res.status(400).json({ error: 'You cannot disable, reject, or change the role of your own account.' });
      }
    }

    if (password !== undefined && password !== '') {
      if (String(password).length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters' });
      }
      user.passwordHash = await bcrypt.hash(password, 10);
    }

    if (role && ['admin', 'operator', 'readonly'].includes(role)) user.role = role;
    if (typeof isActive === 'boolean') user.isActive = isActive;
    if (fullName) user.fullName = fullName;
    if (approvalStatus && ['pending', 'approved', 'rejected'].includes(approvalStatus)) {
      user.approvalStatus = approvalStatus;
      if (approvalStatus === 'approved') user.isActive = true;
      if (approvalStatus === 'rejected') user.isActive = false;
    }

    await user.save();
    await recordAudit(req, 'UPDATE_USER', 'User', user._id, {
      role: user.role,
      isActive: user.isActive,
      approvalStatus: user.approvalStatus
    });
    res.json({
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        requestedRole: user.requestedRole,
        approvalStatus: user.approvalStatus,
        isActive: user.isActive
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
