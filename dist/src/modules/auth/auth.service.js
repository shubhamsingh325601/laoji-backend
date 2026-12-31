"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const notification_service_1 = require("../notification/notification.service");
const uploads_service_1 = require("../uploads/uploads.service");
const vendor_onboarding_1 = require("../notification/templates/push/vendor-onboarding");
const password_reset_otp_1 = require("../notification/templates/email/password-reset-otp");
const config_1 = require("@nestjs/config");
const jwt_1 = require("@nestjs/jwt");
const drizzle_orm_1 = require("drizzle-orm");
const bcrypt = __importStar(require("bcryptjs"));
const crypto_1 = require("crypto");
const database_module_1 = require("../../config/database.module");
const schema_1 = require("../../../drizzle/schema");
const duration_1 = require("../../common/utils/duration");
const referral_code_1 = require("../../common/utils/referral-code");
const catalog_types_1 = require("../catalog/catalog.types");
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
let AuthService = class AuthService {
    db;
    jwt;
    config;
    notifications;
    uploads;
    constructor(db, jwt, config, notifications, uploads) {
        this.db = db;
        this.jwt = jwt;
        this.config = config;
        this.notifications = notifications;
        this.uploads = uploads;
    }
    async requestOtp(phone, role) {
        const testMode = this.config.get('NODE_ENV') !== 'production' ||
            this.config.get('OTP_TEST_MODE') === true;
        const code = testMode ? '123456' : String((0, crypto_1.randomInt)(0, 1_000_000)).padStart(6, '0');
        const codeHash = await bcrypt.hash(code, 10);
        await this.db.insert(schema_1.otpCodes).values({
            phone,
            purpose: `login:${role}`,
            codeHash,
            expiresAt: new Date(Date.now() + OTP_TTL_MS),
        });
        return testMode ? { devOtp: code } : {};
    }
    async verifyOtp(phone, role, code, deviceId) {
        const [otp] = await this.db
            .select()
            .from(schema_1.otpCodes)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.otpCodes.phone, phone), (0, drizzle_orm_1.eq)(schema_1.otpCodes.purpose, `login:${role}`), (0, drizzle_orm_1.isNull)(schema_1.otpCodes.consumedAt), (0, drizzle_orm_1.gt)(schema_1.otpCodes.expiresAt, new Date())))
            .orderBy((0, drizzle_orm_1.desc)(schema_1.otpCodes.createdAt))
            .limit(1);
        if (!otp) {
            throw new common_1.BadRequestException('OTP expired or not found — request a new one');
        }
        if (otp.attemptCount >= OTP_MAX_ATTEMPTS) {
            throw new common_1.BadRequestException('Too many incorrect attempts — request a new OTP');
        }
        const matches = await bcrypt.compare(code, otp.codeHash);
        if (!matches) {
            await this.db
                .update(schema_1.otpCodes)
                .set({ attemptCount: otp.attemptCount + 1 })
                .where((0, drizzle_orm_1.eq)(schema_1.otpCodes.id, otp.id));
            throw new common_1.BadRequestException('Incorrect OTP');
        }
        await this.db.update(schema_1.otpCodes).set({ consumedAt: new Date() }).where((0, drizzle_orm_1.eq)(schema_1.otpCodes.id, otp.id));
        const user = await this.findOrCreateByPhone(phone, role);
        if (user.status !== 'active') {
            throw new common_1.UnauthorizedException('This account has been suspended. Please contact support.');
        }
        const tokens = await this.issueTokens(user.id, user.role, deviceId);
        return { tokens, userId: user.id, role: user.role };
    }
    async adminLogin(email, password) {
        const trimmedInput = email.trim().toLowerCase();
        const cleanPhone = trimmedInput.replace(/^(\+91|0)/, '');
        let [user] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.users.email, trimmedInput), (0, drizzle_orm_1.eq)(schema_1.users.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.users.phone, trimmedInput)), (0, drizzle_orm_1.eq)(schema_1.users.role, 'admin')))
            .limit(1);
        if (!user &&
            (trimmedInput === 'admin@laojionline.com' ||
                trimmedInput === 'admin@laoji.in' ||
                trimmedInput === 'admin@laoji.app' ||
                trimmedInput === 'admin')) {
            [user] = await this.db
                .select()
                .from(schema_1.users)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.ilike)(schema_1.users.email, 'owner@laojionline.com'), (0, drizzle_orm_1.eq)(schema_1.users.role, 'admin')))
                .limit(1);
        }
        if (user && user.passwordHash) {
            if (user.status !== 'active') {
                throw new common_1.UnauthorizedException('This account has been suspended');
            }
            const matches = await bcrypt.compare(password, user.passwordHash);
            if (matches) {
                const tokens = await this.issueTokens(user.id, user.role);
                return { tokens, userId: user.id, role: user.role };
            }
        }
        const [manager] = await this.db
            .select()
            .from(schema_1.areaManagers)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.areaManagers.email, trimmedInput), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, trimmedInput)), (0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)))
            .limit(1);
        if (manager && manager.passwordHash) {
            const matches = await bcrypt.compare(password, manager.passwordHash);
            if (matches) {
                let [managerUser] = await this.db
                    .select()
                    .from(schema_1.users)
                    .where((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.users.email, manager.email), (0, drizzle_orm_1.eq)(schema_1.users.phone, manager.phone)))
                    .limit(1);
                if (!managerUser) {
                    [managerUser] = await this.db
                        .insert(schema_1.users)
                        .values({
                        name: manager.name,
                        email: manager.email,
                        phone: manager.phone,
                        role: 'area_manager',
                        status: 'active',
                        passwordHash: manager.passwordHash,
                    })
                        .returning();
                }
                else if (managerUser.role !== 'area_manager' && managerUser.role !== 'admin') {
                    await this.db
                        .update(schema_1.users)
                        .set({ role: 'area_manager', passwordHash: manager.passwordHash })
                        .where((0, drizzle_orm_1.eq)(schema_1.users.id, managerUser.id));
                }
                const tokens = await this.issueTokens(managerUser.id, 'area_manager');
                return {
                    tokens,
                    userId: managerUser.id,
                    role: 'area_manager',
                    areaManager: {
                        id: manager.id,
                        name: manager.name,
                        email: manager.email,
                        phone: manager.phone,
                        pincode: manager.pincode,
                        serviceAreaId: manager.serviceAreaId,
                    },
                };
            }
        }
        throw new common_1.UnauthorizedException('Invalid email or password');
    }
    async areaManagerLogin(identifier, password) {
        const trimmedInput = identifier.trim().toLowerCase();
        const cleanPhone = trimmedInput.replace(/^(\+91|0)/, '');
        const [manager] = await this.db
            .select()
            .from(schema_1.areaManagers)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.areaManagers.email, trimmedInput), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, trimmedInput)), (0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)))
            .limit(1);
        if (!manager || !manager.passwordHash) {
            throw new common_1.UnauthorizedException('Invalid Area Manager email, phone or password');
        }
        const matches = await bcrypt.compare(password, manager.passwordHash);
        if (!matches) {
            throw new common_1.UnauthorizedException('Invalid Area Manager email, phone or password');
        }
        let [managerUser] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.users.email, manager.email), (0, drizzle_orm_1.eq)(schema_1.users.phone, manager.phone)))
            .limit(1);
        if (!managerUser) {
            [managerUser] = await this.db
                .insert(schema_1.users)
                .values({
                name: manager.name,
                email: manager.email,
                phone: manager.phone,
                role: 'area_manager',
                status: 'active',
                passwordHash: manager.passwordHash,
            })
                .returning();
        }
        else {
            await this.db
                .update(schema_1.users)
                .set({ role: 'area_manager', passwordHash: manager.passwordHash })
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, managerUser.id));
        }
        const tokens = await this.issueTokens(managerUser.id, 'area_manager');
        return {
            tokens,
            userId: managerUser.id,
            role: 'area_manager',
            areaManager: {
                id: manager.id,
                name: manager.name,
                email: manager.email,
                phone: manager.phone,
                pincode: manager.pincode,
                serviceAreaId: manager.serviceAreaId,
            },
        };
    }
    async customerLogin(phone, password, deviceId) {
        const cleanPhone = phone.trim().replace(/^(\+91|0)/, '');
        const [user] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.users.role, 'customer')))
            .limit(1);
        if (!user) {
            throw new common_1.UnauthorizedException('No account found with this phone number. Please sign up.');
        }
        if (!user.passwordHash) {
            throw new common_1.UnauthorizedException('Password is not set for this account. Please sign up or reset your password.');
        }
        if (user.status !== 'active') {
            throw new common_1.UnauthorizedException('This account has been suspended. Please contact support.');
        }
        const matches = await bcrypt.compare(password, user.passwordHash);
        if (!matches) {
            throw new common_1.UnauthorizedException('Incorrect password. Please try again.');
        }
        const tokens = await this.issueTokens(user.id, user.role, deviceId);
        const { passwordHash: _hash, ...safeUser } = user;
        return { tokens, userId: user.id, role: user.role, user: safeUser };
    }
    async customerRegister(dto) {
        const cleanPhone = dto.phone.trim().replace(/^(\+91|0)/, '');
        const [existing] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.users.role, 'customer'), (0, drizzle_orm_1.eq)(schema_1.users.status, 'active')))
            .limit(1);
        const passwordHash = await bcrypt.hash(dto.password, 10);
        if (existing) {
            if (existing.passwordHash) {
                throw new common_1.ConflictException('An account with this phone number already exists. Please log in.');
            }
            const updates = { passwordHash };
            if (dto.name?.trim()) {
                updates.name = dto.name.trim();
            }
            const [updated] = await this.db
                .update(schema_1.users)
                .set(updates)
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, existing.id))
                .returning();
            const tokens = await this.issueTokens(updated.id, 'customer', dto.deviceId);
            const { passwordHash: _hash, ...safeUser } = updated;
            return { tokens, userId: updated.id, role: 'customer', user: safeUser };
        }
        let referrerId = null;
        const referralCode = (0, referral_code_1.normalizeReferralCode)(dto.referralCode);
        if (referralCode) {
            const [referrer] = await this.db
                .select({ id: schema_1.users.id })
                .from(schema_1.users)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.referralCode, referralCode), (0, drizzle_orm_1.eq)(schema_1.users.role, 'customer'), (0, drizzle_orm_1.eq)(schema_1.users.status, 'active')))
                .limit(1);
            if (!referrer) {
                throw new common_1.BadRequestException('Invalid referral code. Please check it or leave it blank.');
            }
            referrerId = referrer.id;
        }
        const [created] = await this.db
            .insert(schema_1.users)
            .values({
            phone: cleanPhone,
            role: 'customer',
            passwordHash,
            name: dto.name?.trim() || null,
            referredBy: referrerId,
        })
            .returning();
        await (0, referral_code_1.ensureReferralCode)(this.db, created.id).catch(() => undefined);
        const tokens = await this.issueTokens(created.id, 'customer', dto.deviceId);
        const { passwordHash: _hash, ...safeUser } = created;
        return { tokens, userId: created.id, role: 'customer', user: safeUser };
    }
    async partnerLogin(phone, password, deviceId) {
        let cleanPhone = phone.replace(/[^0-9]/g, '');
        if (cleanPhone.length === 12 && cleanPhone.startsWith('91'))
            cleanPhone = cleanPhone.slice(2);
        if (cleanPhone.length === 11 && cleanPhone.startsWith('0'))
            cleanPhone = cleanPhone.slice(1);
        const [user] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.users.role, 'delivery_partner')))
            .limit(1);
        if (!user) {
            throw new common_1.UnauthorizedException('No partner account found with this phone number. Please register.');
        }
        if (!user.passwordHash) {
            throw new common_1.UnauthorizedException('Password is not set for this account. Please reset password or contact support.');
        }
        if (user.status !== 'active') {
            throw new common_1.UnauthorizedException('This account has been suspended. Please contact support.');
        }
        const matches = await bcrypt.compare(password, user.passwordHash);
        if (!matches) {
            throw new common_1.UnauthorizedException('Incorrect password. Please try again.');
        }
        const tokens = await this.issueTokens(user.id, user.role, deviceId);
        let [partner] = await this.db
            .select()
            .from(schema_1.deliveryPartners)
            .where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.userId, user.id))
            .limit(1);
        if (!partner) {
            [partner] = await this.db
                .insert(schema_1.deliveryPartners)
                .values({
                userId: user.id,
                vehicleType: 'bike',
                kycStatus: 'pending',
            })
                .returning();
        }
        const { passwordHash: _hash, ...safeUser } = user;
        return { tokens, userId: user.id, role: user.role, user: safeUser, partner };
    }
    async partnerRegister(dto) {
        let cleanPhone = dto.phone.replace(/[^0-9]/g, '');
        if (cleanPhone.length === 12 && cleanPhone.startsWith('91'))
            cleanPhone = cleanPhone.slice(2);
        if (cleanPhone.length === 11 && cleanPhone.startsWith('0'))
            cleanPhone = cleanPhone.slice(1);
        const [existing] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.users.role, 'delivery_partner'), (0, drizzle_orm_1.eq)(schema_1.users.status, 'active')))
            .limit(1);
        const passwordHash = await bcrypt.hash(dto.password, 10);
        let user;
        if (existing) {
            if (existing.passwordHash) {
                throw new common_1.ConflictException('A partner account with this phone number already exists. Please log in.');
            }
            const updates = { passwordHash };
            if (dto.name?.trim()) {
                updates.name = dto.name.trim();
            }
            const [updated] = await this.db
                .update(schema_1.users)
                .set(updates)
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, existing.id))
                .returning();
            user = updated;
        }
        else {
            const [created] = await this.db
                .insert(schema_1.users)
                .values({
                phone: cleanPhone,
                role: 'delivery_partner',
                passwordHash,
                name: dto.name?.trim() || null,
            })
                .returning();
            user = created;
        }
        let [partner] = await this.db
            .select()
            .from(schema_1.deliveryPartners)
            .where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.userId, user.id))
            .limit(1);
        if (!partner) {
            [partner] = await this.db
                .insert(schema_1.deliveryPartners)
                .values({
                userId: user.id,
                vehicleType: dto.vehicleType || 'bike',
                kycStatus: 'pending',
            })
                .returning();
        }
        else if (dto.vehicleType && partner.vehicleType !== dto.vehicleType) {
            const [updatedPartner] = await this.db
                .update(schema_1.deliveryPartners)
                .set({ vehicleType: dto.vehicleType })
                .where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, partner.id))
                .returning();
            partner = updatedPartner;
        }
        const tokens = await this.issueTokens(user.id, 'delivery_partner', dto.deviceId);
        const { passwordHash: _hash, ...safeUser } = user;
        return { tokens, userId: user.id, role: 'delivery_partner', user: safeUser, partner };
    }
    async vendorLogin(identifier, password, deviceId) {
        const email = typeof identifier === 'object' ? identifier.email : undefined;
        const phone = typeof identifier === 'object' ? identifier.phone : identifier;
        let user;
        if (email && email.trim()) {
            const trimmedEmail = email.trim().toLowerCase();
            const [u] = await this.db
                .select()
                .from(schema_1.users)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.ilike)(schema_1.users.email, trimmedEmail), (0, drizzle_orm_1.eq)(schema_1.users.role, 'vendor')))
                .limit(1);
            user = u;
        }
        else if (phone && phone.trim()) {
            const trimmedPhone = phone.trim();
            const [u] = await this.db
                .select()
                .from(schema_1.users)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.phone, trimmedPhone), (0, drizzle_orm_1.eq)(schema_1.users.role, 'vendor')))
                .limit(1);
            user = u;
        }
        else {
            throw new common_1.BadRequestException('Please provide your email address or mobile number');
        }
        if (!user) {
            throw new common_1.UnauthorizedException('Invalid email or password');
        }
        if (!user.passwordHash) {
            throw new common_1.UnauthorizedException('Password not set for this account. Please use Forgot Password to set one.');
        }
        if (user.status !== 'active') {
            throw new common_1.UnauthorizedException('This account has been suspended. Please contact support.');
        }
        const matches = await bcrypt.compare(password, user.passwordHash);
        if (!matches) {
            throw new common_1.UnauthorizedException('Invalid email or password');
        }
        const tokens = await this.issueTokens(user.id, user.role, deviceId);
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.userId, user.id)).limit(1);
        return {
            tokens,
            userId: user.id,
            role: user.role,
            mustChangePassword: !!user.mustChangePassword,
            vendor: vendor
                ? {
                    ...vendor,
                    email: user.email,
                    phone: user.phone,
                    mustChangePassword: !!user.mustChangePassword,
                }
                : undefined,
        };
    }
    async createPassword(userId, newPassword) {
        const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, userId)).limit(1);
        if (!user) {
            throw new common_1.NotFoundException('User account not found');
        }
        const passwordHash = await bcrypt.hash(newPassword, 10);
        await this.db
            .update(schema_1.users)
            .set({
            passwordHash,
            mustChangePassword: false,
        })
            .where((0, drizzle_orm_1.eq)(schema_1.users.id, userId));
        return {
            success: true,
            message: 'Password created successfully',
            mustChangePassword: false,
        };
    }
    async vendorRegister(dto) {
        const trimmedPhone = dto.phone.trim();
        const trimmedEmail = dto.email?.trim() ? dto.email.trim().toLowerCase() : null;
        if (trimmedEmail) {
            const [emailUser] = await this.db
                .select()
                .from(schema_1.users)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.ilike)(schema_1.users.email, trimmedEmail), (0, drizzle_orm_1.eq)(schema_1.users.role, 'vendor'), (0, drizzle_orm_1.eq)(schema_1.users.status, 'active')))
                .limit(1);
            if (emailUser && emailUser.phone !== trimmedPhone) {
                throw new common_1.ConflictException('An account with this email address already exists.');
            }
        }
        const [existingUser] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.phone, trimmedPhone), (0, drizzle_orm_1.eq)(schema_1.users.role, 'vendor'), (0, drizzle_orm_1.eq)(schema_1.users.status, 'active')))
            .limit(1);
        const passwordHash = await bcrypt.hash(dto.password, 10);
        let userId;
        if (existingUser) {
            const [existingVendor] = await this.db
                .select()
                .from(schema_1.vendors)
                .where((0, drizzle_orm_1.eq)(schema_1.vendors.userId, existingUser.id))
                .limit(1);
            if (existingVendor || existingUser.passwordHash) {
                throw new common_1.ConflictException('An account with this phone number already exists. Please log in.');
            }
            await this.db
                .update(schema_1.users)
                .set({
                passwordHash,
                ...(trimmedEmail ? { email: trimmedEmail } : {}),
            })
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, existingUser.id));
            userId = existingUser.id;
        }
        else {
            const [createdUser] = await this.db
                .insert(schema_1.users)
                .values({
                phone: trimmedPhone,
                email: trimmedEmail,
                role: 'vendor',
                status: 'active',
                passwordHash,
            })
                .returning();
            userId = createdUser.id;
        }
        const [existingVendor] = await this.db
            .select()
            .from(schema_1.vendors)
            .where((0, drizzle_orm_1.eq)(schema_1.vendors.userId, userId))
            .limit(1);
        let vendorRecord;
        if (existingVendor) {
            const [updated] = await this.db
                .update(schema_1.vendors)
                .set({
                businessName: dto.businessName,
                ownerName: dto.ownerName,
                type: dto.type,
                businessType: dto.businessType ?? (dto.type === 'restaurant' ? 'restaurant' : 'grocery'),
                ...(dto.imageUrl ? { imageUrl: dto.imageUrl } : {}),
                shopAddress: dto.shopAddress ?? undefined,
                ...((0, catalog_types_1.isDefaultPickup)(dto.pickupLat, dto.pickupLng) ? {} : { pickupLat: dto.pickupLat, pickupLng: dto.pickupLng }),
            })
                .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, existingVendor.id))
                .returning();
            vendorRecord = updated;
        }
        else {
            const [created] = await this.db
                .insert(schema_1.vendors)
                .values({
                userId,
                businessName: dto.businessName,
                ownerName: dto.ownerName,
                type: dto.type,
                businessType: dto.businessType ?? (dto.type === 'restaurant' ? 'restaurant' : 'grocery'),
                imageUrl: dto.imageUrl ?? null,
                shopAddress: dto.shopAddress ?? null,
                pickupLat: dto.pickupLat,
                pickupLng: dto.pickupLng,
                radiusKm: catalog_types_1.DEFAULT_VENDOR_RADIUS_KM,
            })
                .returning();
            vendorRecord = created;
            if (this.notifications) {
                this.notifications.notifyAllAdminsPush('vendor_registered', (0, vendor_onboarding_1.vendorRegisteredAdminPush)(dto.businessName, dto.ownerName, created.id));
            }
        }
        const tokens = await this.issueTokens(userId, 'vendor');
        return { tokens, userId, role: 'vendor', vendor: vendorRecord };
    }
    maskEmail(email) {
        const [local, domain] = email.split('@');
        if (!domain)
            return '***';
        if (local.length <= 2)
            return `${local[0] ?? '*'}***@${domain}`;
        return `${local[0]}${'*'.repeat(Math.min(local.length - 2, 4))}${local[local.length - 1]}@${domain}`;
    }
    forgotPasswordOtpKey(user) {
        return (user.phone?.trim() || user.id).slice(0, 20);
    }
    async requestForgotPassword(phoneOrEmail, role = 'vendor') {
        const trimmedInput = phoneOrEmail.trim().toLowerCase();
        if (!trimmedInput) {
            throw new common_1.BadRequestException('Please enter your registered email address');
        }
        const isEmail = trimmedInput.includes('@');
        const cleanPhone = trimmedInput.replace(/^(\+91|0)/, '');
        if (role === 'area_manager') {
            const [manager] = await this.db
                .select()
                .from(schema_1.areaManagers)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.areaManagers.email, trimmedInput), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, trimmedInput)), (0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)))
                .limit(1);
            if (!manager) {
                throw new common_1.NotFoundException('No active Area Manager account found with this email or mobile');
            }
            const testMode = this.config.get('NODE_ENV') !== 'production' ||
                this.config.get('OTP_TEST_MODE') === true;
            const code = testMode ? '123456' : String((0, crypto_1.randomInt)(0, 1_000_000)).padStart(6, '0');
            const codeHash = await bcrypt.hash(code, 10);
            await this.db.insert(schema_1.otpCodes).values({
                phone: manager.phone,
                purpose: `reset_password:area_manager`,
                codeHash,
                expiresAt: new Date(Date.now() + OTP_TTL_MS),
            });
            if (this.notifications && manager.email) {
                this.notifications
                    .sendDirectEmail(manager.email, {
                    subject: 'Laoji Area Manager — Password Reset Verification Code',
                    html: `<p>Your password reset code is: <strong>${code}</strong></p><p>Valid for 5 minutes.</p>`,
                })
                    .catch(() => { });
            }
            return {
                message: `Password reset verification code dispatched to ${manager.email}`,
                ...(testMode ? { devOtp: code } : {}),
            };
        }
        const [user] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)(isEmail
            ? (0, drizzle_orm_1.ilike)(schema_1.users.email, trimmedInput)
            : (0, drizzle_orm_1.eq)(schema_1.users.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.users.role, role)))
            .limit(1);
        if (!user) {
            throw new common_1.NotFoundException(isEmail
                ? 'No account found with this email address'
                : 'No account found with this phone number');
        }
        if (!user.email?.trim()) {
            throw new common_1.BadRequestException('No email address is registered for this account. Please add your email in your profile or contact support.');
        }
        if (!this.notifications) {
            throw new common_1.ServiceUnavailableException('Email service is temporarily unavailable. Please try again later.');
        }
        const code = String((0, crypto_1.randomInt)(0, 1_000_000)).padStart(6, '0');
        const codeHash = await bcrypt.hash(code, 10);
        await this.db.insert(schema_1.otpCodes).values({
            phone: this.forgotPasswordOtpKey(user),
            purpose: `reset_password:${role}`,
            codeHash,
            expiresAt: new Date(Date.now() + OTP_TTL_MS),
        });
        const emailResult = await this.notifications.sendDirectEmail(user.email.trim(), (0, password_reset_otp_1.passwordResetOtpEmail)({
            code,
            name: user.name,
            role,
            expiresInMinutes: OTP_TTL_MS / 60_000,
        }));
        if (!emailResult.ok) {
            throw new common_1.ServiceUnavailableException('Could not send verification code email right now. Please try again later.');
        }
        const maskedEmail = this.maskEmail(user.email.trim());
        return {
            message: `Password reset verification code sent to ${maskedEmail}`,
            maskedEmail,
        };
    }
    async resetPasswordWithOtp(phoneOrEmail, code, newPassword, role = 'vendor') {
        const trimmedInput = phoneOrEmail.trim().toLowerCase();
        const isEmail = trimmedInput.includes('@');
        const cleanPhone = trimmedInput.replace(/^(\+91|0)/, '');
        if (role === 'area_manager') {
            const [manager] = await this.db
                .select()
                .from(schema_1.areaManagers)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.areaManagers.email, trimmedInput), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, trimmedInput)), (0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)))
                .limit(1);
            if (!manager) {
                throw new common_1.NotFoundException('Area Manager account not found');
            }
            const [otp] = await this.db
                .select()
                .from(schema_1.otpCodes)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.otpCodes.phone, manager.phone), (0, drizzle_orm_1.eq)(schema_1.otpCodes.purpose, `reset_password:area_manager`), (0, drizzle_orm_1.isNull)(schema_1.otpCodes.consumedAt), (0, drizzle_orm_1.gt)(schema_1.otpCodes.expiresAt, new Date())))
                .orderBy((0, drizzle_orm_1.desc)(schema_1.otpCodes.createdAt))
                .limit(1);
            if (!otp) {
                throw new common_1.BadRequestException('Verification code expired or not found. Please request a new one.');
            }
            if (otp.attemptCount >= OTP_MAX_ATTEMPTS) {
                throw new common_1.BadRequestException('Too many incorrect attempts — please request a new code');
            }
            const matches = await bcrypt.compare(code, otp.codeHash);
            if (!matches) {
                await this.db
                    .update(schema_1.otpCodes)
                    .set({ attemptCount: otp.attemptCount + 1 })
                    .where((0, drizzle_orm_1.eq)(schema_1.otpCodes.id, otp.id));
                throw new common_1.BadRequestException('Incorrect verification code');
            }
            await this.db.update(schema_1.otpCodes).set({ consumedAt: new Date() }).where((0, drizzle_orm_1.eq)(schema_1.otpCodes.id, otp.id));
            const newPasswordHash = await bcrypt.hash(newPassword, 10);
            await this.db
                .update(schema_1.areaManagers)
                .set({ passwordHash: newPasswordHash, updatedAt: new Date() })
                .where((0, drizzle_orm_1.eq)(schema_1.areaManagers.id, manager.id));
            let [managerUser] = await this.db
                .select()
                .from(schema_1.users)
                .where((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.users.email, manager.email), (0, drizzle_orm_1.eq)(schema_1.users.phone, manager.phone)))
                .limit(1);
            if (!managerUser) {
                [managerUser] = await this.db
                    .insert(schema_1.users)
                    .values({
                    name: manager.name,
                    email: manager.email,
                    phone: manager.phone,
                    role: 'area_manager',
                    status: 'active',
                    passwordHash: newPasswordHash,
                })
                    .returning();
            }
            else {
                await this.db
                    .update(schema_1.users)
                    .set({ passwordHash: newPasswordHash, role: 'area_manager' })
                    .where((0, drizzle_orm_1.eq)(schema_1.users.id, managerUser.id));
            }
            const tokens = await this.issueTokens(managerUser.id, 'area_manager');
            return { tokens, userId: managerUser.id, role: 'area_manager', message: 'Password reset successfully' };
        }
        const [user] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)(isEmail
            ? (0, drizzle_orm_1.ilike)(schema_1.users.email, trimmedInput)
            : (0, drizzle_orm_1.eq)(schema_1.users.phone, cleanPhone), (0, drizzle_orm_1.eq)(schema_1.users.role, role)))
            .limit(1);
        if (!user) {
            throw new common_1.NotFoundException('User account not found');
        }
        const [otp] = await this.db
            .select()
            .from(schema_1.otpCodes)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.otpCodes.phone, this.forgotPasswordOtpKey(user)), (0, drizzle_orm_1.eq)(schema_1.otpCodes.purpose, `reset_password:${role}`), (0, drizzle_orm_1.isNull)(schema_1.otpCodes.consumedAt), (0, drizzle_orm_1.gt)(schema_1.otpCodes.expiresAt, new Date())))
            .orderBy((0, drizzle_orm_1.desc)(schema_1.otpCodes.createdAt))
            .limit(1);
        if (!otp) {
            throw new common_1.BadRequestException('Verification code expired or not found. Please request a new one.');
        }
        if (otp.attemptCount >= OTP_MAX_ATTEMPTS) {
            throw new common_1.BadRequestException('Too many incorrect attempts — please request a new code');
        }
        const matches = await bcrypt.compare(code, otp.codeHash);
        if (!matches) {
            await this.db
                .update(schema_1.otpCodes)
                .set({ attemptCount: otp.attemptCount + 1 })
                .where((0, drizzle_orm_1.eq)(schema_1.otpCodes.id, otp.id));
            throw new common_1.BadRequestException('Incorrect verification code');
        }
        await this.db.update(schema_1.otpCodes).set({ consumedAt: new Date() }).where((0, drizzle_orm_1.eq)(schema_1.otpCodes.id, otp.id));
        const passwordHash = await bcrypt.hash(newPassword, 10);
        await this.db.update(schema_1.users).set({ passwordHash }).where((0, drizzle_orm_1.eq)(schema_1.users.id, user.id));
        const tokens = await this.issueTokens(user.id, user.role);
        const { passwordHash: _hash, ...safeUser } = user;
        return { tokens, userId: user.id, role: user.role, user: safeUser, message: 'Password reset successfully' };
    }
    async refresh(refreshToken) {
        let payload;
        try {
            payload = this.jwt.verify(refreshToken, {
                secret: this.config.get('JWT_REFRESH_SECRET'),
            });
        }
        catch {
            throw new common_1.UnauthorizedException('Invalid or expired refresh token');
        }
        const [row] = await this.db
            .select()
            .from(schema_1.authTokens)
            .where((0, drizzle_orm_1.eq)(schema_1.authTokens.id, payload.jti))
            .limit(1);
        if (!row || row.expiresAt < new Date()) {
            throw new common_1.UnauthorizedException('Invalid or expired refresh token');
        }
        if (row.revokedAt) {
            const rotatedRecently = Date.now() - new Date(row.revokedAt).getTime() < 120_000;
            if (rotatedRecently) {
                const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, row.userId)).limit(1);
                if (user) {
                    return this.issueTokens(user.id, user.role, row.deviceId ?? undefined);
                }
            }
            throw new common_1.UnauthorizedException('Refresh token has already been rotated');
        }
        const hash = hashToken(refreshToken);
        if (hash !== row.refreshTokenHash) {
            throw new common_1.UnauthorizedException('Invalid or expired refresh token');
        }
        const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, row.userId)).limit(1);
        if (!user) {
            throw new common_1.UnauthorizedException('User no longer exists');
        }
        await this.db
            .update(schema_1.authTokens)
            .set({ revokedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.authTokens.id, row.id));
        return this.issueTokens(user.id, user.role, row.deviceId ?? undefined);
    }
    async me(userId) {
        const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, userId)).limit(1);
        if (!user) {
            throw new common_1.UnauthorizedException('User no longer exists');
        }
        const { passwordHash: _passwordHash, ...safeUser } = user;
        return safeUser;
    }
    async updateEmail(userId, email) {
        const [existing] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.email, email)).limit(1);
        if (existing && existing.id !== userId) {
            throw new common_1.ConflictException('This email is already in use by another account');
        }
        const [user] = await this.db.update(schema_1.users).set({ email }).where((0, drizzle_orm_1.eq)(schema_1.users.id, userId)).returning();
        if (!user)
            throw new common_1.UnauthorizedException('User no longer exists');
        const { passwordHash: _passwordHash, ...safeUser } = user;
        return safeUser;
    }
    async updateProfile(userId, dto) {
        if (dto.email) {
            const [existing] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.email, dto.email)).limit(1);
            if (existing && existing.id !== userId) {
                throw new common_1.ConflictException('This email is already in use by another account');
            }
        }
        const updates = {};
        if (dto.name !== undefined)
            updates.name = dto.name.trim();
        if (dto.email !== undefined)
            updates.email = dto.email.trim();
        if (Object.keys(updates).length === 0)
            return this.me(userId);
        const [user] = await this.db.update(schema_1.users).set(updates).where((0, drizzle_orm_1.eq)(schema_1.users.id, userId)).returning();
        if (!user)
            throw new common_1.UnauthorizedException('User no longer exists');
        const { passwordHash: _passwordHash, ...safeUser } = user;
        return safeUser;
    }
    async deleteAccount(userId) {
        const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, userId)).limit(1);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        if (user.role === 'vendor') {
            const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.userId, userId)).limit(1);
            if (vendor) {
                const activeGrocery = await this.db
                    .select({ id: schema_1.groceryOrders.id })
                    .from(schema_1.groceryOrders)
                    .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.groceryOrders.vendorId, vendor.id), (0, drizzle_orm_1.inArray)(schema_1.groceryOrders.status, [
                    'placed',
                    'vendor_accepted',
                    'preparing',
                    'ready',
                    'handed_over',
                    'delivery_assigned',
                    'picked_up',
                    'out_for_delivery',
                ])))
                    .limit(1);
                const [restaurant] = await this.db
                    .select()
                    .from(schema_1.restaurants)
                    .where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, vendor.id))
                    .limit(1);
                let activeFood = [];
                if (restaurant) {
                    activeFood = await this.db
                        .select({ id: schema_1.foodOrders.id })
                        .from(schema_1.foodOrders)
                        .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.foodOrders.restaurantId, restaurant.id), (0, drizzle_orm_1.inArray)(schema_1.foodOrders.status, [
                        'placed',
                        'vendor_accepted',
                        'preparing',
                        'ready',
                        'handed_over',
                        'delivery_assigned',
                        'picked_up',
                        'out_for_delivery',
                    ])))
                        .limit(1);
                }
                if (activeGrocery.length > 0 || activeFood.length > 0) {
                    throw new common_1.BadRequestException('Cannot delete account while you have active orders in progress. Please complete or cancel remaining orders first.');
                }
                await this.db
                    .update(schema_1.vendors)
                    .set({ isOpen: false })
                    .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendor.id));
                if (restaurant) {
                    await this.db
                        .update(schema_1.restaurants)
                        .set({ isOpen: false })
                        .where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, restaurant.id));
                }
                if (vendor.imageUrl) {
                    await this.uploads?.deleteMedia(vendor.imageUrl);
                }
                if (restaurant?.imageUrl) {
                    await this.uploads?.deleteMedia(restaurant.imageUrl);
                }
            }
        }
        else if (user.role === 'delivery_partner') {
            await this.db
                .update(schema_1.deliveryPartners)
                .set({ isOnline: false })
                .where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.userId, userId));
        }
        const kycDocs = await this.db.select().from(schema_1.kycDocuments).where((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, userId));
        await this.db.delete(schema_1.kycDocuments).where((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, userId));
        for (const doc of kycDocs) {
            await this.uploads?.deleteMedia(doc.publicId || doc.secureUrl);
        }
        await this.db
            .update(schema_1.users)
            .set({ status: 'suspended', phone: null, email: null, name: null })
            .where((0, drizzle_orm_1.eq)(schema_1.users.id, userId));
        await this.db
            .update(schema_1.authTokens)
            .set({ revokedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.authTokens.userId, userId));
        return { success: true, message: 'Account deleted successfully' };
    }
    async findOrCreateByPhone(phone, role) {
        const [existing] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.phone, phone), (0, drizzle_orm_1.eq)(schema_1.users.role, role), (0, drizzle_orm_1.eq)(schema_1.users.status, 'active')))
            .limit(1);
        if (existing)
            return existing;
        try {
            const [created] = await this.db.insert(schema_1.users).values({ phone, role, status: 'active' }).returning();
            return created;
        }
        catch {
            throw new common_1.ConflictException('Account creation conflict — try again');
        }
    }
    async issueTokens(userId, role, deviceId) {
        const accessExpiresIn = this.config.get('JWT_ACCESS_EXPIRES_IN') ?? '7d';
        const accessSecret = this.config.get('JWT_ACCESS_SECRET');
        const refreshSecret = this.config.get('JWT_REFRESH_SECRET');
        const refreshExpiresIn = this.config.get('JWT_REFRESH_EXPIRES_IN') ?? '90d';
        const accessPayload = { sub: userId, role };
        const accessToken = this.jwt.sign(accessPayload, {
            secret: accessSecret,
            expiresIn: Math.floor((0, duration_1.parseDurationMs)(accessExpiresIn, 7 * 24 * 60 * 60 * 1000) / 1000),
        });
        const jti = (0, crypto_1.randomUUID)();
        const refreshPayload = { sub: userId, jti };
        const refreshToken = this.jwt.sign(refreshPayload, {
            secret: refreshSecret,
            expiresIn: Math.floor((0, duration_1.parseDurationMs)(refreshExpiresIn, 90 * 24 * 60 * 60 * 1000) / 1000),
        });
        await this.db.insert(schema_1.authTokens).values({
            id: jti,
            userId,
            refreshTokenHash: hashToken(refreshToken),
            deviceId: deviceId ?? null,
            expiresAt: new Date(Date.now() + (0, duration_1.parseDurationMs)(refreshExpiresIn, 90 * 24 * 60 * 60 * 1000)),
        });
        return { accessToken, refreshToken };
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DRIZZLE)),
    __param(3, (0, common_1.Optional)()),
    __param(4, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [Object, jwt_1.JwtService,
        config_1.ConfigService,
        notification_service_1.NotificationService,
        uploads_service_1.UploadsService])
], AuthService);
function hashToken(token) {
    return (0, crypto_1.createHash)('sha256').update(token).digest('hex');
}
//# sourceMappingURL=auth.service.js.map