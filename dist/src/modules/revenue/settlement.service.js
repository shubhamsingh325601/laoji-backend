"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SettlementService = void 0;
const common_1 = require("@nestjs/common");
const drizzle_orm_1 = require("drizzle-orm");
const database_module_1 = require("../../config/database.module");
const schema_1 = require("../../../drizzle/schema");
const wallet_service_1 = require("../wallet/wallet.service");
const coupon_service_1 = require("../coupon/coupon.service");
const notification_service_1 = require("../notification/notification.service");
const rider_payout_service_1 = require("./rider-payout.service");
let SettlementService = class SettlementService {
    db;
    wallet;
    couponService;
    notifications;
    riderPayouts;
    constructor(db, wallet, couponService, notifications, riderPayouts) {
        this.db = db;
        this.wallet = wallet;
        this.couponService = couponService;
        this.notifications = notifications;
        this.riderPayouts = riderPayouts;
    }
    async vendorIdForUser(userId) {
        const [row] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.userId, userId)).limit(1);
        if (!row)
            throw new common_1.NotFoundException('Vendor profile not set up yet');
        return row.id;
    }
    async partnerIdForUser(userId) {
        const [row] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.userId, userId)).limit(1);
        if (!row)
            throw new common_1.NotFoundException('Delivery partner profile not set up yet');
        return row.id;
    }
    async generateForDeliveredOrder(type, orderId) {
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const [order] = await this.db.select().from(table).where((0, drizzle_orm_1.eq)(table.id, orderId)).limit(1);
        if (!order)
            return null;
        const riderPayout = await this.riderPayouts.forOrder(type, orderId);
        const vendorPayout = Math.round((order.subtotal - order.platformCommission) * 100) / 100;
        let collectedFee = order.deliveryFee;
        if (order.couponCode) {
            const [coupon] = await this.db.select().from(schema_1.coupons).where((0, drizzle_orm_1.eq)(schema_1.coupons.code, order.couponCode)).limit(1);
            if (coupon?.discountType === 'free_delivery') {
                collectedFee = Math.max(0, order.deliveryFee - (order.discount ?? 0));
            }
        }
        const deliveryMargin = Math.round(collectedFee * 100) / 100;
        const [settlement] = await this.db
            .insert(schema_1.settlements)
            .values({
            ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
            vendorPayout,
            deliveryPayout: riderPayout,
            platformShare: order.platformCommission,
            deliveryMargin,
            commissionPctSnapshot: order.commissionPct,
        })
            .returning();
        if (order.couponCode) {
            await this.confirmAffiliateCommission(order, type, orderId);
        }
        try {
            await this.issueCustomerOrderReward(order, type, orderId);
        }
        catch (err) {
            console.error('[SettlementService] Failed to issue customer order reward on delivery:', err);
        }
        try {
            await this.wallet.creditReferralReward(order.customerId, type, orderId, order.subtotal);
        }
        catch (err) {
            console.error('[SettlementService] Failed to credit referral reward on order delivery:', err);
        }
        return settlement;
    }
    async confirmAffiliateCommission(order, type, orderId) {
        try {
            const [coupon] = await this.db
                .select()
                .from(schema_1.coupons)
                .where((0, drizzle_orm_1.eq)(schema_1.coupons.code, order.couponCode))
                .limit(1);
            if (!coupon ||
                !coupon.beneficiaryUserId ||
                coupon.affiliateCommissionValue == null ||
                coupon.affiliateCommissionValue <= 0) {
                return;
            }
            let commission = 0;
            if (coupon.affiliateCommissionType === 'order_percentage') {
                commission = Math.round(((order.subtotal * coupon.affiliateCommissionValue) / 100) * 100) / 100;
            }
            else if (coupon.affiliateCommissionType === 'percentage') {
                commission = Math.round(((order.platformCommission * coupon.affiliateCommissionValue) / 100) * 100) / 100;
            }
            else {
                commission = Math.min(coupon.affiliateCommissionValue, order.platformCommission);
            }
            if (commission > 0) {
                const [pending] = await this.db
                    .select()
                    .from(schema_1.walletTransactions)
                    .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.walletTransactions.orderId, orderId), (0, drizzle_orm_1.eq)(schema_1.walletTransactions.type, 'affiliate_commission'), (0, drizzle_orm_1.eq)(schema_1.walletTransactions.status, 'pending')))
                    .limit(1);
                if (pending) {
                    await this.wallet.confirmCommissionOnDelivery(type, orderId);
                }
                else {
                    const wallet = await this.wallet.getOrCreateWallet(coupon.beneficiaryUserId);
                    const orderCode = orderId.slice(0, 8).toUpperCase();
                    await this.db.insert(schema_1.walletTransactions).values({
                        walletId: wallet.id,
                        userId: coupon.beneficiaryUserId,
                        amount: commission,
                        type: 'affiliate_commission',
                        status: 'completed',
                        description: `Affiliate referral commission for ${type} order #${orderCode} (Coupon: ${coupon.code})`,
                        orderId,
                        orderType: type,
                        couponCode: coupon.code,
                    });
                    await this.db
                        .update(schema_1.wallets)
                        .set({
                        balance: (0, drizzle_orm_1.sql) `${schema_1.wallets.balance} + ${commission}`,
                        totalEarned: (0, drizzle_orm_1.sql) `${schema_1.wallets.totalEarned} + ${commission}`,
                        updatedAt: new Date(),
                    })
                        .where((0, drizzle_orm_1.eq)(schema_1.wallets.id, wallet.id));
                }
                await this.db
                    .update(schema_1.coupons)
                    .set({ totalRedemptions: (0, drizzle_orm_1.sql) `${schema_1.coupons.totalRedemptions} + 1` })
                    .where((0, drizzle_orm_1.eq)(schema_1.coupons.id, coupon.id));
            }
        }
        catch (err) {
            console.error('[SettlementService] Failed to credit affiliate commission on order delivery:', err);
        }
    }
    async issueCustomerOrderReward(order, type, orderId) {
        const subtotal = Number(order.subtotal) || 0;
        const validityDays = await this.wallet.scratchCardExpiryDays();
        const expiresAt = new Date(Date.now() + validityDays * 86400000);
        if (subtotal < 100) {
            const card = await this.wallet.issueScratchCard(order.customerId, type, orderId);
            if (card) {
                this.notifications.notifyPush(order.customerId, 'order_scratch_card_earned', {
                    title: '🎉 You earned a Scratch Card!',
                    body: `Scratch now to win ₹1–₹5 in wallet cashback! Valid for ${validityDays} days.`,
                    data: {
                        orderId,
                        orderType: type,
                        scratchCardId: card.id,
                        expiresAt: expiresAt.toISOString(),
                    },
                });
            }
        }
        else if (subtotal < 200) {
            const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
            const code = `SAVE5-${randomSuffix}`;
            await this.couponService.create({
                code,
                discountType: 'percentage',
                discountValue: 5,
                minOrderValue: 100,
                maxDiscount: 50,
                description: '5% OFF on your next order (Order reward)',
                customerId: order.customerId,
                sourceOrderId: orderId,
                maxUsesPerUser: 1,
                isActive: true,
                showInApp: true,
                expiresAt: expiresAt.toISOString(),
            });
            this.notifications.notifyPush(order.customerId, 'order_coupon_reward_5', {
                title: '🎁 5% OFF Coupon Earned!',
                body: `Use code ${code} for 5% discount on your next order (Min order ₹100). Valid for ${validityDays} days!`,
                data: {
                    orderId,
                    orderType: type,
                    couponCode: code,
                    expiresAt: expiresAt.toISOString(),
                },
            });
        }
        else {
            const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
            const code = `SAVE10-${randomSuffix}`;
            await this.couponService.create({
                code,
                discountType: 'percentage',
                discountValue: 10,
                minOrderValue: 200,
                maxDiscount: 100,
                description: '10% OFF on your next order (Order reward)',
                customerId: order.customerId,
                sourceOrderId: orderId,
                maxUsesPerUser: 1,
                isActive: true,
                showInApp: true,
                expiresAt: expiresAt.toISOString(),
            });
            this.notifications.notifyPush(order.customerId, 'order_coupon_reward_10', {
                title: '🎁 10% OFF Coupon Earned!',
                body: `Use code ${code} for 10% discount on your next order (Min order ₹200). Valid for ${validityDays} days!`,
                data: {
                    orderId,
                    orderType: type,
                    couponCode: code,
                    expiresAt: expiresAt.toISOString(),
                },
            });
        }
    }
    async listForVendor(vendorId) {
        const groceryRows = await this.db.select().from(schema_1.groceryOrders).where((0, drizzle_orm_1.eq)(schema_1.groceryOrders.vendorId, vendorId));
        const restaurantRows = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, vendorId));
        const foodRows = restaurantRows.length
            ? await this.db.select().from(schema_1.foodOrders).where((0, drizzle_orm_1.inArray)(schema_1.foodOrders.restaurantId, restaurantRows.map((r) => r.id)))
            : [];
        const groceryIds = groceryRows.map((o) => o.id);
        const foodIds = foodRows.map((o) => o.id);
        if (!groceryIds.length && !foodIds.length)
            return [];
        const [gSettlements, fSettlements] = await Promise.all([
            groceryIds.length ? this.db.select().from(schema_1.settlements).where((0, drizzle_orm_1.inArray)(schema_1.settlements.groceryOrderId, groceryIds)) : [],
            foodIds.length ? this.db.select().from(schema_1.settlements).where((0, drizzle_orm_1.inArray)(schema_1.settlements.foodOrderId, foodIds)) : [],
        ]);
        return [...gSettlements, ...fSettlements].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((s) => this.toSummary(s));
    }
    async listForPartner(partnerId) {
        const groceryRows = await this.db.select().from(schema_1.groceryOrders).where((0, drizzle_orm_1.eq)(schema_1.groceryOrders.deliveryPartnerId, partnerId));
        const foodRows = await this.db.select().from(schema_1.foodOrders).where((0, drizzle_orm_1.eq)(schema_1.foodOrders.deliveryPartnerId, partnerId));
        const groceryIds = groceryRows.map((o) => o.id);
        const foodIds = foodRows.map((o) => o.id);
        if (!groceryIds.length && !foodIds.length)
            return [];
        const [gSettlements, fSettlements] = await Promise.all([
            groceryIds.length ? this.db.select().from(schema_1.settlements).where((0, drizzle_orm_1.inArray)(schema_1.settlements.groceryOrderId, groceryIds)) : [],
            foodIds.length ? this.db.select().from(schema_1.settlements).where((0, drizzle_orm_1.inArray)(schema_1.settlements.foodOrderId, foodIds)) : [],
        ]);
        return [...gSettlements, ...fSettlements].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((s) => this.toSummary(s));
    }
    toSummary(s) {
        return {
            id: s.id,
            type: (s.groceryOrderId ? 'grocery' : 'food'),
            orderId: (s.groceryOrderId ?? s.foodOrderId),
            orderCode: (s.groceryOrderId ?? s.foodOrderId).slice(0, 8).toUpperCase(),
            vendorPayout: s.vendorPayout,
            deliveryPayout: s.deliveryPayout,
            platformShare: s.platformShare,
            deliveryMargin: s.deliveryMargin,
            commissionPctSnapshot: s.commissionPctSnapshot,
            createdAt: s.createdAt,
        };
    }
    async requestPartnerWithdrawal(userId) {
        const [partner] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.userId, userId)).limit(1);
        if (!partner)
            throw new common_1.NotFoundException('Delivery partner profile not set up yet');
        if (partner.kycStatus !== 'verified') {
            throw new common_1.BadRequestException('KYC verification required before withdrawal. Please upload your Aadhaar card (front and back) to complete verification.');
        }
        const settlementsList = await this.listForPartner(partner.id);
        const totalEarnings = settlementsList.reduce((sum, s) => sum + s.deliveryPayout, 0);
        return {
            success: true,
            message: 'Withdrawal request submitted successfully. Funds will be transferred to your registered bank / UPI account.',
            availableBalance: totalEarnings,
            kycStatus: partner.kycStatus,
        };
    }
    async listAllForAdmin() {
        const rows = await this.db.select().from(schema_1.settlements).orderBy((0, drizzle_orm_1.desc)(schema_1.settlements.createdAt)).limit(200);
        return rows.map((s) => this.toSummary(s));
    }
};
exports.SettlementService = SettlementService;
exports.SettlementService = SettlementService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DRIZZLE)),
    __metadata("design:paramtypes", [Object, wallet_service_1.WalletService,
        coupon_service_1.CouponService,
        notification_service_1.NotificationService,
        rider_payout_service_1.RiderPayoutService])
], SettlementService);
//# sourceMappingURL=settlement.service.js.map