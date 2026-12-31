"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.passwordResetOtpEmail = passwordResetOtpEmail;
const email_layout_1 = require("./email-layout");
const ROLE_LABELS = {
    customer: 'Customer',
    vendor: 'Vendor Partner',
    delivery_partner: 'Delivery Partner',
    area_manager: 'Area Manager',
};
function passwordResetOtpEmail(params) {
    const displayName = params.name?.trim() || 'User';
    const roleLabel = ROLE_LABELS[params.role || ''] || 'Laoji Account';
    const expiresInMinutes = params.expiresInMinutes ?? 5;
    const html = `
    <h2 style="color: #0A1938; margin-top: 0; font-size: 22px;">Password Reset Verification Code</h2>
    <p>Hello <strong>${displayName}</strong>,</p>
    <p>We received a request to reset the password for your Laoji <strong>${roleLabel}</strong> account. Use the verification code below to set a new password:</p>

    <div style="background-color: #F0F4EE; border: 2px dashed #1F4B3F; padding: 20px; margin: 24px 0; border-radius: 10px; text-align: center;">
      <p style="margin: 0 0 8px 0; font-size: 12px; text-transform: uppercase; letter-spacing: 1.5px; color: #3E4B45; font-weight: 700;">
        One-Time Verification Code
      </p>
      <p style="margin: 0; font-size: 34px; letter-spacing: 8px; font-weight: 800; color: #0A1938; font-family: 'Courier New', monospace;">
        ${params.code}
      </p>
      <p style="margin: 10px 0 0 0; font-size: 13px; color: #64706A;">
        Valid for <strong>${expiresInMinutes} minutes</strong>. Do not share this code with anyone.
      </p>
    </div>

    <p style="font-size: 14px; color: #3E4B45;">
      If you did not request a password reset, you can safely ignore this email. Your current password will remain unchanged.
    </p>
  `;
    return {
        subject: 'Laoji — Password Reset Verification Code',
        html: (0, email_layout_1.wrapInLaojiEmailLayout)(html, `Your Laoji password reset code is ${params.code}`),
    };
}
//# sourceMappingURL=password-reset-otp.js.map