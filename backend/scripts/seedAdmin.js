const dotenv = require('dotenv');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const { validatePasswordStrength } = require('../utils/passwordValidator');

dotenv.config();

async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const firstName = (process.env.ADMIN_FIRST_NAME || 'Campus').trim();
  const lastName = (process.env.ADMIN_LAST_NAME || 'Admin').trim();

  if (!email) {
    console.error('❌ ADMIN_EMAIL environment variable is required.');
    process.exit(1);
  }

  try {
    await connectDB();

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      if (existingUser.role === 'admin') {
        console.log(`✅ Admin account already exists for ${email}.`);
        return;
      }

      existingUser.role = 'admin';
      existingUser.isDisabled = false;
      existingUser.isEmailVerified = true;
      await existingUser.save();
      console.log(`✅ Existing user ${email} promoted to admin.`);
      return;
    }

    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      console.error(`❌ Invalid ADMIN_PASSWORD: ${passwordCheck.message}`);
      process.exit(1);
    }

    await User.create({
      email,
      passwordHash: password,
      role: 'admin',
      isEmailVerified: true,
      verificationMethod: 'seed',
      profile: {
        firstName,
        lastName,
      },
    });

    console.log(`✅ Admin account created for ${email}.`);
  } catch (error) {
    console.error('❌ Failed to seed admin account:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
}

seedAdmin();
