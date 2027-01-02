import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Role from '../models/Role.js';

// Short-TTL in-memory cache to avoid 2 MongoDB round-trips on every single API request
const authCache = new Map();
const AUTH_CACHE_TTL_MS = 15000;

export const invalidateAuthCache = (userId = null) => {
  if (userId) authCache.delete(String(userId));
  else authCache.clear();
};

export const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authorized, token missing' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'divya_murti_sacred_erp_pos_jwt_secret_key_2026_98374823947');
    const cacheKey = String(decoded.id);
    const now = Date.now();
    const cached = authCache.get(cacheKey);
    if (cached && now < cached.expiresAt) {
      req.user = cached.user;
      req.userPermissions = cached.permissions;
      return next();
    }

    const user = await User.findById(decoded.id).select('-password').lean();
    if (!user || user.status !== 'active') {
      authCache.delete(cacheKey);
      return res.status(401).json({ success: false, message: 'User not found or inactive' });
    }

    // Load role permissions
    const role = await Role.findOne({ slug: user.role_slug }).lean();
    const rolePermissions = role ? role.permissions : [];

    // Apply custom permission overrides
    let effectivePermissions = [...rolePermissions];
    if (user.customPermissions && user.customPermissions.length > 0) {
      for (const override of user.customPermissions) {
        if (override.is_granted) {
          if (!effectivePermissions.includes(override.permission)) {
            effectivePermissions.push(override.permission);
          }
        } else {
          effectivePermissions = effectivePermissions.filter(p => p !== override.permission);
        }
      }
    }

    authCache.set(cacheKey, {
      user,
      permissions: effectivePermissions,
      expiresAt: now + AUTH_CACHE_TTL_MS,
    });

    req.user = user;
    req.userPermissions = effectivePermissions;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
};

export const requirePermission = (permissionSlug) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // Super admin and Admin bypass all permission checks
    if (req.user.role_slug === 'super-admin' || req.user.role_slug === 'admin' || !permissionSlug) {
      return next();
    }

    if (req.userPermissions && req.userPermissions.includes(permissionSlug)) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: `Permission denied: ${permissionSlug} required to access this resource`
    });
  };
};
