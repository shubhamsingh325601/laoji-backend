// Mirrors the drizzle-orm/pg-core `user_role` enum (drizzle/schema.ts).
export type UserRole = 'customer' | 'vendor' | 'delivery_partner' | 'admin' | 'area_manager';

// Roles that authenticate via phone+OTP. Admin and Area Manager use password auth.
export const OTP_ROLES = ['customer', 'vendor', 'delivery_partner', 'area_manager'] as const;
export type OtpRole = (typeof OTP_ROLES)[number];

export interface JwtAccessPayload {
  sub: string; // user id
  role: UserRole;
  areaManagerId?: string;
  pincode?: string;
  serviceAreaId?: string;
}

export interface JwtRefreshPayload {
  sub: string; // user id
  jti: string; // matches an auth_tokens.id row
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}
