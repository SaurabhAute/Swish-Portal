const nodemailer = require('nodemailer');

let customTransport = null;

function setMailerTransport(transport) {
  customTransport = transport;
}

function resetMailerTransport() {
  customTransport = null;
}

function createSmtpTransport() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

function getFromAddress() {
  return process.env.MAIL_FROM || process.env.SMTP_USER || 'Swish Portal <no-reply@swish.local>';
}

/**
 * Send an email via configured SMTP transport (or custom test transport).
 * Never logs OTP codes, reset tokens, or approval tokens.
 */
async function sendMail({ to, subject, text, html }) {
  if (customTransport) {
    return customTransport.sendMail({
      from: getFromAddress(),
      to,
      subject,
      text,
      html,
    });
  }

  const hasSmtpCredentials = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  if (!hasSmtpCredentials) {
    if (process.env.MAIL_DEV_LOG === 'true' && process.env.NODE_ENV !== 'production') {
      console.log(`[MAIL_DEV_LOG] Email queued for ${to} | Subject: ${subject}`);
      return { accepted: [to], devLogged: true };
    }
    throw new Error('SMTP credentials (SMTP_USER, SMTP_PASS) are not configured');
  }

  const transport = createSmtpTransport();
  const info = await transport.sendMail({
    from: getFromAddress(),
    to,
    subject,
    text,
    html,
  });

  if (process.env.MAIL_DEV_LOG === 'true' && process.env.NODE_ENV !== 'production') {
    console.log(`[MAIL_DEV_LOG] Email sent to ${to} | Subject: ${subject}`);
  }

  return info;
}

async function sendVerificationCodeEmail({ to, code }) {
  const subject = 'Swish Portal — Your 6-digit verification code';
  const text = [
    'Welcome to Swish Portal!',
    '',
    `Your verification code is: ${code}`,
    '',
    'This code expires in 10 minutes and can only be used once.',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Verify your Swish Portal email</h2>
      <p>Enter the following 6-digit code to activate your account:</p>
      <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; margin: 20px 0;">${code}</p>
      <p>This code expires in 10 minutes and works once.</p>
      <p style="color: #666; font-size: 12px;">If you did not try to sign up, you can safely ignore this email.</p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

async function sendExistingAccountWarningEmail({ to, ip, device }) {
  const subject = 'Swish Portal — Sign-up attempt with your email';
  const text = [
    'Someone just tried to register a new Swish Portal account using your email address.',
    '',
    `Device: ${device || 'Unknown device'}`,
    `IP Address: ${ip || 'Unknown'}`,
    `Time: ${new Date().toISOString()}`,
    '',
    'Your existing account was NOT changed.',
    'If this was not you, consider changing your password if you suspect someone knows it.',
  ].join('\n');

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Sign-up attempt on your email</h2>
      <p>Someone tried to create a new Swish Portal account with your email address.</p>
      <ul>
        <li><strong>Device:</strong> ${device || 'Unknown device'}</li>
        <li><strong>IP:</strong> ${ip || 'Unknown'}</li>
        <li><strong>Time:</strong> ${new Date().toUTCString()}</li>
      </ul>
      <p>Your existing account was <strong>not</strong> modified.</p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

async function sendLoginApprovalEmail({ to, approveUrl, denyUrl, device, ip, time }) {
  const subject = 'Swish Portal — Was this you? New device login attempt';
  const text = [
    'A login attempt with your email and password was made from an unrecognized device.',
    '',
    `Device: ${device}`,
    `IP Address: ${ip}`,
    `Time: ${time}`,
    '',
    `Yes, it was me (Approve): ${approveUrl}`,
    `No, it wasn't me (Block): ${denyUrl}`,
    '',
    'These links expire in 10 minutes and can only be used once.',
  ].join('\n');

  const html = `
    <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto;">
      <h2>Was this you?</h2>
      <p>Someone entered your email and password from a new device:</p>
      <ul>
        <li><strong>Device:</strong> ${device}</li>
        <li><strong>IP Address:</strong> ${ip}</li>
        <li><strong>Time:</strong> ${time}</li>
      </ul>
      <p style="margin: 24px 0;">
        <a href="${approveUrl}" style="background:#16a34a;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;margin-right:12px;display:inline-block;">Yes, it was me</a>
        <a href="${denyUrl}" style="background:#dc2626;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">No, it wasn't me</a>
      </p>
      <p style="color:#666;font-size:12px;">Links expire in 10 minutes and work once.</p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

async function sendPasswordResetEmail({ to, resetUrl }) {
  const subject = 'Swish Portal — Password reset request';
  const text = [
    'You requested a password reset for your Swish Portal account.',
    '',
    `Reset your password here: ${resetUrl}`,
    '',
    'This link expires in 15 minutes. If you did not request this, ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Reset your password</h2>
      <p>Click the link below to set a new password (expires in 15 minutes):</p>
      <p style="margin: 20px 0;">
        <a href="${resetUrl}" style="background:#f59e0b;color:#000;padding:12px 20px;text-decoration:none;border-radius:6px;font-weight:bold;display:inline-block;">Reset Password</a>
      </p>
      <p style="color:#666;font-size:12px;">If you did not request a password reset, you can safely ignore this email.</p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

module.exports = {
  sendMail,
  sendVerificationCodeEmail,
  sendExistingAccountWarningEmail,
  sendLoginApprovalEmail,
  sendPasswordResetEmail,
  setMailerTransport,
  resetMailerTransport,
};
