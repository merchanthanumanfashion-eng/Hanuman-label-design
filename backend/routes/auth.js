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

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Invalid credentials or inactive account' });
    }

    const valid = await user.comparePassword(password);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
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
    const { role, isActive, fullName, password } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (role && ['admin', 'operator', 'readonly'].includes(role)) user.role = role;
    if (typeof isActive === 'boolean') user.isActive = isActive;
    if (fullName) user.fullName = fullName;
    if (password) user.passwordHash = await bcrypt.hash(password, 10);

    await user.save();
    await recordAudit(req, 'UPDATE_USER', 'User', user._id, { role: user.role, isActive: user.isActive });
    res.json({ user: { id: user._id, username: user.username, email: user.email, fullName: user.fullName, role: user.role, isActive: user.isActive } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
