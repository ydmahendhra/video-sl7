const express = require('express');
const rateLimit = require('express-rate-limit');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { requireAdmin, requirePermission, ALL_ADMIN_PERMISSIONS, sanitizeAccount } = require('../middleware/auth');
const { csrfOriginGuard, logAdminAudit } = require('../middleware/security');
const { canPromoteUsers, PROMOTION_ROLES, isEligibleUser, promotionLookup, promotionFields } = require('../utils/staffPromotion');

const router = express.Router();
router.use(rateLimit({ windowMs: 60000, max: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many staff promotion requests. Please retry shortly.' } }));
router.use(csrfOriginGuard, requireAdmin, requirePermission('staff'));

// Exact, on-demand lookup only; never fetch the whole user collection.
router.post('/candidate', async (req, res) => {
  if (!canPromoteUsers(req.account)) return res.status(403).json({ error: 'Full admin permission required.' });
  try {
    const filter = promotionLookup(req.body?.identifier);
    if (!filter) return res.status(400).json({ error: 'Enter an existing mobile number, email or username.' });
    const { User } = getUserModels();
    const { Admin } = getAdminModels();
    const users = await User.find(filter).select('mobileNumber email username displayName role blocked artistSuspended').limit(2).lean();
    if (users.length !== 1) return res.status(users.length ? 409 : 404).json({ error: users.length ? 'More than one account matches. Use the exact mobile/login ID.' : 'Existing user not found.' });
    const user = users[0];
    const existing = await Admin.findOne({ $or: [{ linkedUserId: user._id }, { mobileNumber: user.mobileNumber }] }).select('role active linkedUserId').lean();
    return res.json({
      candidate: { id: String(user._id), displayName: user.displayName, mobileNumber: user.mobileNumber, email: user.email || '', role: user.role },
      eligible: isEligibleUser(user) && !existing,
      reason: existing ? 'A staff account already exists for this user. Manage it in the staff list.' :
        !isEligibleUser(user) ? 'Suspended or ineligible account.' : '',
    });
  } catch {
    return res.status(500).json({ error: 'Unable to look up existing user.' });
  }
});

router.post('/grant', async (req, res) => {
  if (!canPromoteUsers(req.account)) return res.status(403).json({ error: 'Full admin permission required.' });
  const { userId, role, permissions } = req.body || {};
  if ((typeof userId !== 'string' || !/^[a-f0-9]{24}$/i.test(userId)) || !PROMOTION_ROLES.includes(role) || !Array.isArray(permissions) ||
      permissions.some(p => !ALL_ADMIN_PERMISSIONS.includes(p))) {
    return res.status(400).json({ error: 'Select a valid existing user, staff role and permissions.' });
  }
  try {
    const { User } = getUserModels();
    const { Admin } = getAdminModels();
    const user = await User.findById(userId).select('mobileNumber displayName role blocked artistSuspended passwordHash googleSub').lean();
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (!isEligibleUser(user) || !user.passwordHash) return res.status(409).json({ error: 'This user cannot be promoted.' });
    const exists = await Admin.exists({ $or: [{ linkedUserId: user._id }, { mobileNumber: user.mobileNumber }] });
    if (exists) return res.status(409).json({ error: 'Staff account already exists. Manage it in the staff list.' });
    await Admin.init(); // Ensure the unique user link is enforced before the first promotion.
    const created = await Admin.create(promotionFields(user, req.account, role, permissions));
    await logAdminAudit({
      action: 'user_promoted_to_staff', status: 'success', req, account: req.account,
      targetType: 'admin', targetId: String(created._id),
      details: 'Granted ' + role + ' access to existing user ' + String(user._id),
    });
    return res.status(201).json({ staff: sanitizeAccount(created) });
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ error: 'Staff account already exists.' });
    return res.status(500).json({ error: 'Unable to promote user.' });
  }
});

module.exports = router;
