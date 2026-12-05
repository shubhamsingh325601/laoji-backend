export type UserRole = 'customer' | 'vendor' | 'delivery_partner' | 'admin' | 'area_manager';
export declare const OTP_ROLES: readonly ["customer", "vendor", "delivery_partner", "area_manager"];
export type OtpRole = (typeof OTP_ROLES)[number];
export interface JwtAccessPayload {
    sub: string;
    role: UserRole;
    areaManagerId?: string;
    pincode?: string;
    serviceAreaId?: string;
}
export interface JwtRefreshPayload {
    sub: string;
    jti: string;
}
export interface TokenPair {
    accessToken: string;
    refreshToken: string;
}
