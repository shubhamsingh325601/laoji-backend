export declare class ForgotPasswordRequestDto {
    phone?: string;
    email?: string;
    role?: 'vendor' | 'customer' | 'delivery_partner' | 'area_manager';
}
export declare class ForgotPasswordResetDto {
    phone?: string;
    email?: string;
    code: string;
    newPassword: string;
    role?: 'vendor' | 'customer' | 'delivery_partner' | 'area_manager';
}
