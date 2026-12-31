const { ADMIN_ROLES, ALL_ADMIN_PERMISSIONS } = require('../middleware/auth');

const canPromoteUsers = account => account?.role === 'super_admin' ||
  (account?.role === 'admin' && (!Array.isArray(account.permissions) || account.permissions.length === 0));
const PROMOTION_ROLES = ADMIN_ROLES.filter(role => role !== 'super_admin');
const isEligibleUser = user => Boolean(user && ['user', 'artist'].includes(user.role) &&
  !user.blocked && !(user.role === 'artist' && user.artistSuspended));
const normalizeLoginId = raw => String(raw || '').replace(/[\s\-()]/g, '').trim();

function promotionLookup(identifier) {
  const value = String(identifier || '').trim().toLowerCase();
  if (!value || value.length > 254) return null;
  return { $or: [{ mobileNumber: normalizeLoginId(value) }, { username: value }, { email: value }] };
}

function promotionFields(user, actor, role, permissions) {
  if (!canPromoteUsers(actor) || !PROMOTION_ROLES.includes(role)) throw Error('Invalid promotion role or permission.');
  if (!isEligibleUser(user) || !user.mobileNumber || !user.passwordHash) throw Error('This user cannot be promoted.');
  if (!Array.isArray(permissions) || permissions.some(p => !ALL_ADMIN_PERMISSIONS.includes(p))) {
    throw Error('Invalid staff permissions.');
  }
  // Separate staff credentials use the existing password hash at promotion.
  // Public user password recovery or linking a different Google account can
  // never reset/replace privileged credentials. Never copy wallet/history.
  return {
    linkedUserId: user._id,
    ...(user.googleSub ? { linkedGoogleSub: String(user.googleSub) } : {}),
    mobileNumber: user.mobileNumber,
    displayName: user.displayName || 'Staff',
    passwordHash: user.passwordHash,
    role,
    permissions: [...new Set(permissions)],
    active: true,
    createdBy: actor.displayName || actor.mobileNumber || '',
  };
}

async function passwordLoginAccount({ Admin, User, mobileNumber, rawIdentifier }) {
  const directAdmin = await Admin.findOne({ mobileNumber });
  if (directAdmin) {
    if (!directAdmin.linkedUserId || directAdmin.active !== false) return directAdmin;
    // Deactivating a promoted staff identity restores ordinary user sign-in.
    return User.findById(directAdmin.linkedUserId);
  }
  const user = await User.findOne({
    $or: [{ mobileNumber }, ...(rawIdentifier ? [{ username: rawIdentifier }, { email: rawIdentifier }] : [])],
  });
  if (!user) return null;
  // The exact mobile lookup already checked the staff collection. Additional
  // linked lookup is only needed for a username/email alias.
  if (user.mobileNumber === mobileNumber) return user;
  const linked = await Admin.findOne({ linkedUserId: user._id, active: { $ne: false } });
  return linked || user;
}

async function googleLoginAccount(Admin, user, verifiedSub) {
  if (!isEligibleUser(user) || !verifiedSub || user.googleSub !== verifiedSub) return user;
  // Only the verified Google subject bound at promotion can open staff access.
  const staff = await Admin.findOne({ linkedUserId: user._id, linkedGoogleSub: verifiedSub, active: { $ne: false } });
  return staff || user;
}

module.exports = { canPromoteUsers, PROMOTION_ROLES, isEligibleUser, promotionLookup, promotionFields, passwordLoginAccount, googleLoginAccount };
