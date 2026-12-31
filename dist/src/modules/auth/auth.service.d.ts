import { NotificationService } from '../notification/notification.service';
import { UploadsService } from '../uploads/uploads.service';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Db } from '../../config/database.module';
import { OtpRole, TokenPair, UserRole } from './auth.types';
import { VendorRegisterDto } from './dto/vendor-register.dto';
import { CustomerRegisterDto } from './dto/customer-auth.dto';
import { PartnerRegisterDto } from './dto/partner-auth.dto';
export declare class AuthService {
    private readonly db;
    private readonly jwt;
    private readonly config;
    private readonly notifications?;
    private readonly uploads?;
    constructor(db: Db, jwt: JwtService, config: ConfigService, notifications?: NotificationService | undefined, uploads?: UploadsService | undefined);
    requestOtp(phone: string, role: OtpRole): Promise<{
        devOtp?: string;
    }>;
    verifyOtp(phone: string, role: OtpRole, code: string, deviceId?: string): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
    }>;
    adminLogin(email: string, password: string): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        areaManager?: any;
    }>;
    areaManagerLogin(identifier: string, password: string): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        areaManager: any;
    }>;
    customerLogin(phone: string, password: string, deviceId?: string): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        user: any;
    }>;
    customerRegister(dto: CustomerRegisterDto): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        user: any;
    }>;
    partnerLogin(phone: string, password: string, deviceId?: string): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        user: any;
        partner?: any;
    }>;
    partnerRegister(dto: PartnerRegisterDto): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        user: any;
        partner?: any;
    }>;
    vendorLogin(identifier: {
        email?: string;
        phone?: string;
    } | string, password: string, deviceId?: string): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        mustChangePassword: boolean;
        vendor?: any;
    }>;
    createPassword(userId: string, newPassword: string): Promise<{
        success: boolean;
        message: string;
        mustChangePassword: boolean;
    }>;
    vendorRegister(dto: VendorRegisterDto): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        vendor: any;
    }>;
    private maskEmail;
    private forgotPasswordOtpKey;
    requestForgotPassword(phoneOrEmail: string, role?: OtpRole): Promise<{
        message: string;
        maskedEmail?: string;
        devOtp?: string;
    }>;
    resetPasswordWithOtp(phoneOrEmail: string, code: string, newPassword: string, role?: OtpRole): Promise<{
        tokens: TokenPair;
        userId: string;
        role: UserRole;
        user?: any;
        message: string;
    }>;
    refresh(refreshToken: string): Promise<TokenPair>;
    me(userId: string): Promise<{
        id: string;
        phone: string | null;
        email: string | null;
        role: "customer" | "vendor" | "delivery_partner" | "area_manager" | "admin";
        status: "active" | "suspended";
        name: string | null;
        city: string | null;
        timezone: string | null;
        notifyStuckOrders: boolean;
        notifyKyc: boolean;
        supportNotes: string | null;
        mustChangePassword: boolean;
        referralCode: string | null;
        referredBy: string | null;
        referralRewardedAt: Date | null;
        createdAt: Date;
    }>;
    updateEmail(userId: string, email: string): Promise<{
        id: string;
        phone: string | null;
        email: string | null;
        role: "customer" | "vendor" | "delivery_partner" | "area_manager" | "admin";
        status: "active" | "suspended";
        name: string | null;
        city: string | null;
        timezone: string | null;
        notifyStuckOrders: boolean;
        notifyKyc: boolean;
        supportNotes: string | null;
        mustChangePassword: boolean;
        referralCode: string | null;
        referredBy: string | null;
        referralRewardedAt: Date | null;
        createdAt: Date;
    }>;
    updateProfile(userId: string, dto: {
        name?: string;
        email?: string;
    }): Promise<{
        id: string;
        phone: string | null;
        email: string | null;
        role: "customer" | "vendor" | "delivery_partner" | "area_manager" | "admin";
        status: "active" | "suspended";
        name: string | null;
        city: string | null;
        timezone: string | null;
        notifyStuckOrders: boolean;
        notifyKyc: boolean;
        supportNotes: string | null;
        mustChangePassword: boolean;
        referralCode: string | null;
        referredBy: string | null;
        referralRewardedAt: Date | null;
        createdAt: Date;
    }>;
    deleteAccount(userId: string): Promise<{
        success: boolean;
        message: string;
    }>;
    private findOrCreateByPhone;
    private issueTokens;
}
