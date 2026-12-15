/**
 * Validate password strength for registration, password reset, password change, and admin seeding.
 * Requires 8-128 characters with at least one uppercase letter, one lowercase letter, and one digit.
 *
 * @param {string} password
 * @returns {{ valid: boolean, message?: string }}
 */
function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return {
      valid: false,
      message: 'Password must be at least 8 characters and include uppercase, lowercase, and a number',
    };
  }

  if (password.length > 128) {
    return {
      valid: false,
      message: 'Password must not exceed 128 characters',
    };
  }

  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      message: 'Password must be at least 8 characters and include uppercase, lowercase, and a number',
    };
  }

  return { valid: true };
}

module.exports = { validatePasswordStrength };
