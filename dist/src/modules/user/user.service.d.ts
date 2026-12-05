import type { Db } from '../../config/database.module';
import { NotificationService } from '../notification/notification.service';
import { CreateAdminUserDto, UpdateAdminUserDto } from './dto/admin-user.dto';
import type { UpdateAddressDto } from './dto/address.dto';
export declare class UserService {
    private readonly db;
    private readonly notifications;
    constructor(db: Db, notifications: NotificationService);
    listUsers(role?: string, search?: string): Promise<{
        id: string;
        phone: string | null;
        email: string | null;
        role: "customer" | "vendor" | "delivery_partner" | "admin" | "area_manager";
        status: "active" | "suspended";
        name: string;
        supportNotes: string;
        address: string;
        createdAt: Date;
        totalOrders: number;
        totalSpend: number;
        walletBalance: number;
    }[]>;
    getUser(id: string): Promise<{
        id: string;
        phone: string | null;
        email: string | null;
        role: "customer" | "vendor" | "delivery_partner" | "admin" | "area_manager";
        status: "active" | "suspended";
        name: string;
        supportNotes: string;
        addresses: any[];
        orderCount: number;
        totalSpend: number;
        walletBalance: number;
        recentOrders: any[];
        createdAt: Date;
    }>;
    updateCustomerAddress(customerId: string, addressId: string, dto: UpdateAddressDto): Promise<{
        id: string;
        userId: string;
        label: string | null;
        lat: number;
        lng: number;
        formattedAddress: string;
        isDefault: boolean;
    }>;
    deleteCustomerAddress(customerId: string, addressId: string): Promise<{
        ok: boolean;
    }>;
    private requireCustomerAddress;
    createUser(dto: CreateAdminUserDto): Promise<{
        id: string;
        name: string | null;
        phone: string | null;
        email: string | null;
        passwordHash: string | null;
        role: "customer" | "vendor" | "delivery_partner" | "admin" | "area_manager";
        status: "active" | "suspended";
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
    updateUser(id: string, dto: UpdateAdminUserDto): Promise<{
        id: string;
        phone: string | null;
        email: string | null;
        passwordHash: string | null;
        role: "customer" | "vendor" | "delivery_partner" | "admin" | "area_manager";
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
    deleteUser(id: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
