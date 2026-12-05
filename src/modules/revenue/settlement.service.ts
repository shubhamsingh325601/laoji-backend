import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../config/database.module';
import { DRIZZLE } from '../../config/database.module';
import {
  coupons,
  deliveryPartners,
  foodOrders,
  groceryOrders,
  restaurants,
  settlements,
  vendors,
  wallets,
  walletTransactions,
} from '../../../drizzle/schema';
import { WalletService } from '../wallet/wallet.service';
import { CouponService } from '../coupon/coupon.service';
import { NotificationService } from '../notification/notification.service';
import { RiderPayoutService } from './rider-payout.service';

type OrderType = 'grocery' | 'food';

@Injectable()
export class SettlementService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly wallet: WalletService,
    private readonly couponService: CouponService,
    private readonly notifications: NotificationService,
    private readonly riderPayouts: RiderPayoutService,
  ) {}

  // Small local identity lookups rather than importing CatalogModule/
  // DeliveryModule here — both of those already import RevenueModule (for
  // config resolution / settlement generation), so importing back would
  // be circular. These are the only two fields either module's own
  // requireVendor/requirePartner equivalents would return that this
  // service actually needs.
  async vendorIdForUser(userId: string): Promise<string> {
    const [row] = await this.db.select().from(vendors).where(eq(vendors.userId, userId)).limit(1);
    if (!row) throw new NotFoundException('Vendor profile not set up yet');
    return row.id;
  }

  async partnerIdForUser(userId: string): Promise<string> {
    const [row] = await this.db.select().from(deliveryPartners).where(eq(deliveryPartners.userId, userId)).limit(1);
    if (!row) throw new NotFoundException('Delivery partner profile not set up yet');
    return row.id;
  }

  // Reuses the exact hook Phase 5/6 already fire from — DeliveryService's
  // OTP-verified delivered transition — same pattern as Phase 6's COD
  // auto-collect and Phase 7's notification dispatch, not a new one.
  // Vendor keeps subtotal minus platform's cut; the delivery partner gets the
  // payout the admin's rider_payout_tiers give for this order's distance —
  // not the delivery fee the customer paid.
  async generateForDeliveredOrder(type: OrderType, orderId: string) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order) return null;
    const riderPayout = await this.riderPayouts.forOrder(type, orderId);

    // Rounded to paise so payout + platform share always add back up to the subtotal.
    const vendorPayout = Math.round((order.subtotal - order.platformCommission) * 100) / 100;
    // The delivery charge the customer actually paid counts as Laoji earning; rider pay
    // is tracked separately. A free-delivery voucher waives the fee, so it is not collected.
    let collectedFee = order.deliveryFee;
    if (order.couponCode) {
      const [coupon] = await this.db.select().from(coupons).where(eq(coupons.code, order.couponCode)).limit(1);
      if (coupon?.discountType === 'free_delivery') {
        collectedFee = Math.max(0, order.deliveryFee - (order.discount ?? 0));
      }
    }
    const deliveryMargin = Math.round(collectedFee * 100) / 100;

    const [settlement] = await this.db
      .insert(settlements)
      .values({
        ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
        vendorPayout,
        deliveryPayout: riderPayout,
        platformShare: order.platformCommission,
        deliveryMargin,
        commissionPctSnapshot: order.commissionPct,
      })
      .returning();

    // Confirm or credit affiliate commission from our platform commission into creator's wallet
    if (order.couponCode) {
      await this.confirmAffiliateCommission(order, type, orderId);
    }

    // Reward the customer based on order value:
    // - Under ₹100 order: Scratch card ₹1-₹5
    // - ₹100+ order (< 200): Up to 5% discount coupon for next order
    // - ₹200+ order (>= 200): Up to 10% discount coupon for next order
    // Follows the same expiration (e.g. 15 days) configured by admin.
    try {
      await this.issueCustomerOrderReward(order, type, orderId);
    } catch (err) {
      console.error('[SettlementService] Failed to issue customer order reward on delivery:', err);
    }

    // Pay the referrer if this is their friend's first delivered order. Never allowed to break delivery.
    try {
      await this.wallet.creditReferralReward(order.customerId, type, orderId, order.subtotal);
    } catch (err) {
      console.error('[SettlementService] Failed to credit referral reward on order delivery:', err);
    }

    return settlement;
  }

  private async confirmAffiliateCommission(order: any, type: OrderType, orderId: string) {
    try {
      const [coupon] = await this.db
        .select()
        .from(coupons)
        .where(eq(coupons.code, order.couponCode))
        .limit(1);

      if (
        !coupon ||
        !coupon.beneficiaryUserId ||
        coupon.affiliateCommissionValue == null ||
        coupon.affiliateCommissionValue <= 0
      ) {
        return;
      }

      // Calculate affiliate commission (from order subtotal or platform commission)
      let commission = 0;
      if (coupon.affiliateCommissionType === 'order_percentage') {
        commission = Math.round(((order.subtotal * coupon.affiliateCommissionValue) / 100) * 100) / 100;
      } else if (coupon.affiliateCommissionType === 'percentage') {
        commission = Math.round(((order.platformCommission * coupon.affiliateCommissionValue) / 100) * 100) / 100;
      } else {
        commission = Math.min(coupon.affiliateCommissionValue, order.platformCommission);
      }

      if (commission > 0) {
        // Check if there was already a pending transaction recorded for this order
        const [pending] = await this.db
          .select()
          .from(walletTransactions)
          .where(
            and(
              eq(walletTransactions.orderId, orderId),
              eq(walletTransactions.type, 'affiliate_commission'),
              eq(walletTransactions.status, 'pending'),
            ),
          )
          .limit(1);

        if (pending) {
          await this.wallet.confirmCommissionOnDelivery(type, orderId);
        } else {
          // If not recorded yet, credit directly to wallet and create completed transaction
          const wallet = await this.wallet.getOrCreateWallet(coupon.beneficiaryUserId);
          const orderCode = orderId.slice(0, 8).toUpperCase();

          await this.db.insert(walletTransactions).values({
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
            .update(wallets)
            .set({
              balance: sql`${wallets.balance} + ${commission}`,
              totalEarned: sql`${wallets.totalEarned} + ${commission}`,
              updatedAt: new Date(),
            })
            .where(eq(wallets.id, wallet.id));
        }

        // Increment totalRedemptions on coupon
        await this.db
          .update(coupons)
          .set({ totalRedemptions: sql`${coupons.totalRedemptions} + 1` })
          .where(eq(coupons.id, coupon.id));
      }
    } catch (err) {
      console.error('[SettlementService] Failed to credit affiliate commission on order delivery:', err);
    }
  }

  private async issueCustomerOrderReward(order: any, type: OrderType, orderId: string) {
    const subtotal = Number(order.subtotal) || 0;
    const validityDays = await this.wallet.scratchCardExpiryDays();
    const expiresAt = new Date(Date.now() + validityDays * 86400000);

    if (subtotal < 100) {
      // 1. Under ₹100 order: Scratch card ₹1-₹5 (same expiration as handled by admin)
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
    } else if (subtotal < 200) {
      // 2. ₹100+ order (< 200): Up to 5% discount coupon on next order with min price ₹100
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
    } else {
      // 3. ₹200+ order (>= 200): Up to 10% discount coupon on next order with min price ₹200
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

  async listForVendor(vendorId: string) {
    const groceryRows = await this.db.select().from(groceryOrders).where(eq(groceryOrders.vendorId, vendorId));
    const restaurantRows = await this.db.select().from(restaurants).where(eq(restaurants.vendorId, vendorId));
    const foodRows = restaurantRows.length
      ? await this.db.select().from(foodOrders).where(inArray(foodOrders.restaurantId, restaurantRows.map((r) => r.id)))
      : [];

    const groceryIds = groceryRows.map((o) => o.id);
    const foodIds = foodRows.map((o) => o.id);
    if (!groceryIds.length && !foodIds.length) return [];

    const [gSettlements, fSettlements] = await Promise.all([
      groceryIds.length ? this.db.select().from(settlements).where(inArray(settlements.groceryOrderId, groceryIds)) : [],
      foodIds.length ? this.db.select().from(settlements).where(inArray(settlements.foodOrderId, foodIds)) : [],
    ]);

    return [...gSettlements, ...fSettlements].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((s) => this.toSummary(s));
  }

  async listForPartner(partnerId: string) {
    const groceryRows = await this.db.select().from(groceryOrders).where(eq(groceryOrders.deliveryPartnerId, partnerId));
    const foodRows = await this.db.select().from(foodOrders).where(eq(foodOrders.deliveryPartnerId, partnerId));
    const groceryIds = groceryRows.map((o) => o.id);
    const foodIds = foodRows.map((o) => o.id);
    if (!groceryIds.length && !foodIds.length) return [];

    const [gSettlements, fSettlements] = await Promise.all([
      groceryIds.length ? this.db.select().from(settlements).where(inArray(settlements.groceryOrderId, groceryIds)) : [],
      foodIds.length ? this.db.select().from(settlements).where(inArray(settlements.foodOrderId, foodIds)) : [],
    ]);

    return [...gSettlements, ...fSettlements].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((s) => this.toSummary(s));
  }

  private toSummary(s: typeof settlements.$inferSelect) {
    return {
      id: s.id,
      type: (s.groceryOrderId ? 'grocery' : 'food') as OrderType,
      orderId: (s.groceryOrderId ?? s.foodOrderId)!,
      orderCode: (s.groceryOrderId ?? s.foodOrderId)!.slice(0, 8).toUpperCase(),
      vendorPayout: s.vendorPayout,
      deliveryPayout: s.deliveryPayout,
      platformShare: s.platformShare,
      deliveryMargin: s.deliveryMargin,
      commissionPctSnapshot: s.commissionPctSnapshot,
      createdAt: s.createdAt,
    };
  }

  // ---------- Payout / Withdrawal with KYC Verification ----------

  async requestPartnerWithdrawal(userId: string) {
    const [partner] = await this.db.select().from(deliveryPartners).where(eq(deliveryPartners.userId, userId)).limit(1);
    if (!partner) throw new NotFoundException('Delivery partner profile not set up yet');

    if (partner.kycStatus !== 'verified') {
      throw new BadRequestException(
        'KYC verification required before withdrawal. Please upload your Aadhaar card (front and back) to complete verification.',
      );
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

  // ---------- Admin ----------

  async listAllForAdmin() {
    const rows = await this.db.select().from(settlements).orderBy(desc(settlements.createdAt)).limit(200);
    return rows.map((s) => this.toSummary(s));
  }
}
