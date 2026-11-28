import type { Db } from '../../config/database.module';
import { WalletService } from '../wallet/wallet.service';
import { CouponService } from '../coupon/coupon.service';
import { NotificationService } from '../notification/notification.service';
import { RiderPayoutService } from './rider-payout.service';
type OrderType = 'grocery' | 'food';
export declare class SettlementService {
    private readonly db;
    private readonly wallet;
    private readonly couponService;
    private readonly notifications;
    private readonly riderPayouts;
    constructor(db: Db, wallet: WalletService, couponService: CouponService, notifications: NotificationService, riderPayouts: RiderPayoutService);
    vendorIdForUser(userId: string): Promise<string>;
    partnerIdForUser(userId: string): Promise<string>;
    generateForDeliveredOrder(type: OrderType, orderId: string): Promise<{
        id: string;
        createdAt: Date;
        groceryOrderId: string | null;
        foodOrderId: string | null;
        vendorPayout: number;
        deliveryPayout: number;
        platformShare: number;
        deliveryMargin: number;
        commissionPctSnapshot: number;
    } | null>;
    private confirmAffiliateCommission;
    private issueCustomerOrderReward;
    listForVendor(vendorId: string): Promise<{
        id: string;
        type: OrderType;
        orderId: string;
        orderCode: string;
        vendorPayout: number;
        deliveryPayout: number;
        platformShare: number;
        deliveryMargin: number;
        commissionPctSnapshot: number;
        createdAt: Date;
    }[]>;
    listForPartner(partnerId: string): Promise<{
        id: string;
        type: OrderType;
        orderId: string;
        orderCode: string;
        vendorPayout: number;
        deliveryPayout: number;
        platformShare: number;
        deliveryMargin: number;
        commissionPctSnapshot: number;
        createdAt: Date;
    }[]>;
    private toSummary;
    requestPartnerWithdrawal(userId: string): Promise<{
        success: boolean;
        message: string;
        availableBalance: number;
        kycStatus: "verified";
    }>;
    listAllForAdmin(): Promise<{
        id: string;
        type: OrderType;
        orderId: string;
        orderCode: string;
        vendorPayout: number;
        deliveryPayout: number;
        platformShare: number;
        deliveryMargin: number;
        commissionPctSnapshot: number;
        createdAt: Date;
    }[]>;
}
export {};
