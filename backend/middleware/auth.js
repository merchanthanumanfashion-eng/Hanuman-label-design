const jwt = require('jsonwebtoken');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || 'hanuman_threadstock_secret_change_in_production';

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : req.query.token;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const dbUser = await User.findById(decoded.id)
      .select('_id username fullName email role isActive approvalStatus')
      .lean();
    if (!dbUser || dbUser.approvalStatus === 'rejected' || dbUser.approvalStatus === 'pending' || !dbUser.isActive) {
      return res.status(401).json({ error: 'Invalid or inactive account session' });
    }
    req.user = {
      id: String(dbUser._id),
      username: dbUser.username,
      fullName: dbUser.fullName,
      email: dbUser.email,
      role: dbUser.role
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function authorizeRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    next();
  };
}

async function recordAudit(req, action, entityType = '', entityId = '', details = {}) {
  try {
    await AuditLog.create({
      userId: req?.user?.id || null,
      username: req?.user?.username || 'system',
      role: req?.user?.role || 'system',
      action,
      entityType,
      entityId: String(entityId || ''),
      details,
      ipAddress: req?.ip || ''
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record audit:', err.message);
  }
}

module.exports = { authenticate, authorizeRoles, recordAudit, JWT_SECRET };
