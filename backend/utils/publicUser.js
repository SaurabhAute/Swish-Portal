const fields = 'profile.firstName profile.lastName profile.avatar profile.bio role';

function publicUser(user) {
  const profile = user?.profile || {};
  return {
    id: user?._id || null,
    name: [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim() || 'Unknown',
    avatar: profile.avatar || '',
    bio: profile.bio || '',
    role: user?.role || 'user',
  };
}

// Preserve the existing feed and notification avatar key.
function summary(user) {
  const { id, name, avatar, role } = publicUser(user);
  return { id, name, profilePhotoUrl: avatar, role };
}

function nameFilter(search) {
  const term = String(search || '').trim();
  if (!term) return {};
  const regex = new RegExp(term.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&'), 'i');
  return { $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }] };
}

function userLimit(value) {
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? 20 : Math.max(1, Math.min(n, 50));
}

module.exports = { fields, publicUser, summary, nameFilter, userLimit };
