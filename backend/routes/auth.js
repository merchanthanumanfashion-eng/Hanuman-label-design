const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AuthLock = require('../models/AuthLock');
const { authenticate, authorizeRoles, recordAudit, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

const MAX_ADMINS = 3;
const MAX_WRONG_ADMIN_CODE_ATTEMPTS = 5;
const ADMIN_CODE_WINDOW_MS = 15 * 60 * 1000;
const adminCodeAttempts = new Map();

let localAdminLockTail = Promise.resolve();

function getClientKey(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown');
}

function checkAdminCodeRateLimit(clientKey) {
  const now = Date.now();
  const entry = adminCodeAttempts.get(clientKey);
  if (!entry) return { blocked: false, remaining: MAX_WRONG_ADMIN_CODE_ATTEMPTS };
  if (now - entry.firstAttemptAt > ADMIN_CODE_WINDOW_MS) {
    adminCodeAttempts.delete(clientKey);
    return { blocked: false, remaining: MAX_WRONG_ADMIN_CODE_ATTEMPTS };
  }
  return {
    blocked: entry.count >= MAX_WRONG_ADMIN_CODE_ATTEMPTS,
    remaining: Math.max(0, MAX_WRONG_ADMIN_CODE_ATTEMPTS - entry.count)
  };
}

function recordWrongAdminCode(clientKey) {
  const now = Date.now();
  const entry = adminCodeAttempts.get(clientKey);
  if (!entry || now - entry.firstAttemptAt > ADMIN_CODE_WINDOW_MS) {
    adminCodeAttempts.set(clientKey, { count: 1, firstAttemptAt: now });
  } else {
    entry.count += 1;
  }
}

function clearWrongAdminCode(clientKey) {
  adminCodeAttempts.delete(clientKey);
}

function isTimingSafeMatch(submitted, expected) {
  const a = Buffer.from(String(submitted || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function countActiveAdmins() {
  return User.countDocuments({ role: 'admin', isActive: true });
}

// Serializes admin account creation across both concurrent requests and multiple DB clients
async function withAdminCreationLock(task) {
  const prev = localAdminLockTail;
  let releaseLocal;
  localAdminLockTail = new Promise((resolve) => {
    releaseLocal = resolve;
  });

  await prev;
  const owner = `${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const deadline = Date.now() + 8000;
  let acquired = false;

  try {
    while (Date.now() < deadline) {
      const now = new Date();
      const leaseUntil = new Date(Date.now() + 10000);
      try {
        const lockDoc = await AuthLock.findOneAndUpdate(
          {
            key: 'admin_creation',
            $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }]
          },
          { $set: { lockedUntil: leaseUntil, owner } },
          { upsert: true, new: true }
        );
        if (lockDoc && lockDoc.owner === owner) {
          acquired = true;
          break;
        }
      } catch (err) {
        if (err && err.code !== 11000) throw err;
      }
      await new Promise((r) => setTimeout(r, 30));
    }

    if (!acquired) {
      const busyErr = new Error('Server is busy processing another admin registration. Please try again.');
      busyErr.status = 503;
      throw busyErr;
    }

    return await task();
  } finally {
    if (acquired) {
      try {
        await AuthLock.updateOne(
          { key: 'admin_creation', owner },
          { $set: { lockedUntil: new Date(0), owner: '' } }
        );
      } catch {
        // lease expires automatically
      }
    }
    releaseLocal();
  }
}

// GET /api/auth/registration-status
router.get('/registration-status', async (req, res) => {
  try {
    const activeAdmins = await countActiveAdmins();
    res.json({
      adminLimitReached: activeAdmins >= MAX_ADMINS,
      maxAdmins: MAX_ADMINS
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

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
    const { username, email, password, fullName, role, accountType, adminSecretCode } = req.body;
    if (!username || !email || !password || !fullName) {
      return res.status(400).json({ error: 'Full name, username, email, and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const cleanUsername = String(username).toLowerCase().trim();
    const cleanEmail = String(email).toLowerCase().trim();
    const cleanFullName = String(fullName).trim();
    const wantsAdmin = role === 'admin' || accountType === 'admin';
    const clientKey = getClientKey(req);

    if (wantsAdmin) {
      const currentAdminCount = await countActiveAdmins();
      if (currentAdminCount >= MAX_ADMINS) {
        return res.status(403).json({ error: 'Admin registration is closed' });
      }

      const configuredSecret = String(process.env.ADMIN_SECRET_CODE || '').trim();
      if (!configuredSecret) {
        return res.status(403).json({ error: 'Admin registration is disabled because ADMIN_SECRET_CODE is not set on the server.' });
      }

      const rateStatus = checkAdminCodeRateLimit(clientKey);
      if (rateStatus.blocked) {
        return res.status(429).json({ error: 'Too many invalid admin code attempts. Please try again later.' });
      }

      const submittedSecret = String(adminSecretCode || '').trim();
      if (!isTimingSafeMatch(submittedSecret, configuredSecret)) {
        recordWrongAdminCode(clientKey);
        await recordAudit(
          { user: { id: null, username: cleanUsername, role: 'anonymous' }, ip: req.ip },
          'ADMIN_REGISTER_INVALID_CODE',
          'User',
          cleanUsername
        );
        return res.status(403).json({ error: 'Invalid admin code' });
      }
      clearWrongAdminCode(clientKey);

      const passwordHash = await bcrypt.hash(password, 10);
      const outcome = await withAdminCreationLock(async () => {
        const lockedAdminCount = await countActiveAdmins();
        if (lockedAdminCount >= MAX_ADMINS) {
          return { status: 403, error: 'Admin registration is closed' };
        }

        const existing = await User.findOne({ $or: [{ username: cleanUsername }, { email: cleanEmail }] });
        if (existing) {
          if (existing.username === cleanUsername && existing.email === cleanEmail) {
            return { status: 409, error: 'Both username and email are already registered. Please sign in.' };
          }
          if (existing.username === cleanUsername) {
            return { status: 409, error: `Username "${cleanUsername}" is already taken. Please sign in or choose another username.` };
          }
          return { status: 409, error: `Email "${cleanEmail}" is already registered. Please sign in.` };
        }

        const created = await User.create({
          username: cleanUsername,
          email: cleanEmail,
          passwordHash,
          fullName: cleanFullName,
          role: 'admin',
          requestedRole: 'admin',
          approvalStatus: 'approved',
          isActive: true
        });

        // Post-insert invariant check in case of external/bypass writes
        const verifyCount = await countActiveAdmins();
        if (verifyCount > MAX_ADMINS) {
          await User.deleteOne({ _id: created._id });
          return { status: 403, error: 'Admin registration is closed' };
        }

        return { status: 201, created };
      });

      if (outcome.error) {
        return res.status(outcome.status).json({ error: outcome.error });
      }

      const { created } = outcome;
      await recordAudit(
        { user: { id: created._id, username: created.username, role: created.role }, ip: req.ip },
        'REGISTER_ADMIN',
        'User',
        created._id
      );

      return res.status(201).json({
        message: 'Admin account created successfully. You can now sign in.',
        user: {
          id: created._id,
          username: created.username,
          email: created.email,
          fullName: created.fullName,
          role: created.role
        }
      });
    }

    // Standard User registration (always saved as role: 'user', never trusts browser role)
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

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await User.create({
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      fullName: cleanFullName,
      role: 'user',
      requestedRole: 'user',
      approvalStatus: 'pending',
      isActive: false
    });

    await recordAudit(
      { user: { id: created._id, username: created.username, role: created.role }, ip: req.ip },
      'REGISTER_USER_PENDING',
      'User',
      created._id
    );

    res.status(201).json({
      pending: true,
      message: 'Request sent. You can sign in after an admin approves your account.',
      user: {
        id: created._id,
        username: created.username,
        email: created.email,
        fullName: created.fullName,
        role: created.role,
        approvalStatus: created.approvalStatus
      }
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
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
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    const cleanUsername = String(username).toLowerCase().trim();
    const cleanEmail = String(email).toLowerCase().trim();
    const nextRole = ['admin', 'user', 'operator', 'readonly'].includes(role) ? role : 'user';
    const passwordHash = await bcrypt.hash(password, 10);

    const createDoc = async () => {
      const existing = await User.findOne({ $or: [{ username: cleanUsername }, { email: cleanEmail }] });
      if (existing) return { status: 409, error: 'Username or email already exists' };
      const created = await User.create({
        username: cleanUsername,
        email: cleanEmail,
        passwordHash,
        fullName: String(fullName).trim(),
        role: nextRole,
        requestedRole: nextRole === 'admin' ? 'admin' : 'user',
        approvalStatus: 'approved',
        isActive: true
      });
      return { status: 201, created };
    };

    const outcome = nextRole === 'admin'
      ? await withAdminCreationLock(async () => {
          if ((await countActiveAdmins()) >= MAX_ADMINS) {
            return { status: 403, error: 'Admin registration is closed' };
          }
          const resDoc = await createDoc();
          if (resDoc.created && (await countActiveAdmins()) > MAX_ADMINS) {
            await User.deleteOne({ _id: resDoc.created._id });
            return { status: 403, error: 'Admin registration is closed' };
          }
          return resDoc;
        })
      : await createDoc();

    if (outcome.error) {
      return res.status(outcome.status).json({ error: outcome.error });
    }

    const { created } = outcome;
    await recordAudit(req, 'CREATE_USER', 'User', created._id, { username: created.username, role: created.role });
    res.status(201).json({
      user: { id: created._id, username: created.username, email: created.email, fullName: created.fullName, role: created.role, isActive: created.isActive }
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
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

    const nextRole = (role && ['admin', 'user', 'operator', 'readonly'].includes(role)) ? role : user.role;
    let nextIsActive = typeof isActive === 'boolean' ? isActive : user.isActive;
    const nextApprovalStatus = (approvalStatus && ['pending', 'approved', 'rejected'].includes(approvalStatus))
      ? approvalStatus
      : user.approvalStatus;
    if (approvalStatus === 'approved') nextIsActive = true;
    if (approvalStatus === 'rejected') nextIsActive = false;

    const wasActiveAdmin = user.role === 'admin' && user.isActive === true;
    const willBeActiveAdmin = nextRole === 'admin' && nextIsActive === true;

    const applyUpdate = async () => {
      user.role = nextRole;
      user.isActive = nextIsActive;
      user.approvalStatus = nextApprovalStatus;
      if (fullName) user.fullName = fullName;
      await user.save();
    };

    if (!wasActiveAdmin && willBeActiveAdmin) {
      const limitErr = await withAdminCreationLock(async () => {
        if ((await countActiveAdmins()) >= MAX_ADMINS) {
          return 'Admin registration is closed';
        }
        await applyUpdate();
        if ((await countActiveAdmins()) > MAX_ADMINS) {
          user.role = 'user';
          user.isActive = false;
          await user.save();
          return 'Admin registration is closed';
        }
        return null;
      });
      if (limitErr) {
        return res.status(403).json({ error: limitErr });
      }
    } else {
      await applyUpdate();
    }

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
    res.status(err.status || 500).json({ error: err.message });
  }
});

module.exports = router;
