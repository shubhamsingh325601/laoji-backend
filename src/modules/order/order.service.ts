import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, gte, inArray, or } from 'drizzle-orm';
import type { Db } from '../../config/database.module';
import { DRIZZLE } from '../../config/database.module';
import {
  addresses,
  allocationAttempts,
  coupons,
  deliveryAssignments,
  deliveryPartners,
  foodOrderItems,
  foodOrderRatings,
  foodOrders,
  groceryOrderItems,
  groceryOrders,
  menuCategories,
  menuItemAddons,
  menuItemVariants,
  menuItems,
  orderStatusHistory,
  payments,
  products,
  restaurants,
  scratchCards,
  settlements,
  users,
  vendorDiscountRedemptions,
  vendorProducts,
  vendors,
  walletTransactions,
} from '../../../drizzle/schema';
import { AllocationService } from '../allocation/allocation.service';
import { CatalogService } from '../catalog/catalog.service';
import { DeliveryService } from '../delivery/delivery.service';
import { PaymentService } from '../payment/payment.service';
import { NotificationService } from '../notification/notification.service';
import { orderPlacedVendorPush, orderPlacedAdminPush } from '../notification/templates/push/order-placed';
import { orderConfirmedCustomerPush } from '../notification/templates/push/order-confirmed';
import {
  orderCancelledAdminPush,
  orderCancelledCustomerPush,
  orderCancelledPartnerPush,
  orderCancelledVendorPush,
} from '../notification/templates/push/order-cancelled';
import { pickedUpCustomerPush, pickedUpVendorPush } from '../notification/templates/push/picked-up';
import { outForDeliveryCustomerPush } from '../notification/templates/push/out-for-delivery';
import type { ADMIN_SETTABLE_STATUSES } from './dto/admin-order-actions.dto';
import { RevenueConfigService, type ResolvedRevenueConfig } from '../revenue/revenue-config.service';
import { NewCustomerDeliveryService } from '../revenue/new-customer-delivery.service';
import { CouponService } from '../coupon/coupon.service';
import { VendorDiscountsService } from '../vendor-discounts/vendor-discounts.service';
import { WalletService } from '../wallet/wallet.service';
import { DEFAULT_PICKUP, haversineKm, isVendorOpenNow, roundKm } from '../catalog/catalog.types';
import { PricingService } from '../revenue/pricing.service';
import { ServiceAreaService } from '../service-area/service-area.service';
import { describeMealSlots, effectiveMealTimings, isServedNow } from '../catalog/meal-slots';
import type { CreateGroceryOrderDto } from './dto/create-grocery-order.dto';
import type { CreateFoodOrderDto } from './dto/create-food-order.dto';
import type { AdvanceStatusDto, CorrectStatusDto } from './dto/advance-status.dto';
import type { ChangeOrderVendorDto } from './dto/change-order-vendor.dto';

// A checkout counts as a real order only once payment is satisfied (online paid, or COD chosen),
// or it was and has since moved into the refund flow. Vendors and admin only hear about these.
const CONFIRMED_PAYMENT_STATUSES = ['paid', 'pending_cod', 'collected', 'refund_pending', 'refunded'];

const STATUS_SEQUENCE =['vendor_accepted', 'preparing', 'ready', 'handed_over'] as const;

@Injectable()
export class OrderService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly allocation: AllocationService,
    private readonly catalog: CatalogService,
    private readonly delivery: DeliveryService,
    private readonly payments: PaymentService,
    private readonly notifications: NotificationService,
    private readonly revenueConfig: RevenueConfigService,
    private readonly coupons: CouponService,
    private readonly vendorDiscounts: VendorDiscountsService,
    private readonly wallet: WalletService,
    private readonly newCustomerDelivery: NewCustomerDeliveryService,
    private readonly pricing: PricingService,
    private readonly serviceAreas: ServiceAreaService,
  ) {
    this.payments.onPaymentSatisfied.subscribe(({ type, orderId }) => {
      this.handlePaymentSatisfied(type, orderId).catch((err) => {
        console.error('[OrderService] handlePaymentSatisfied error:', err);
      });
    });
  }

  private orderCode(orderId: string): string {
    return orderId.slice(0, 8).toUpperCase();
  }

  // ---------- Customer: checkout ----------

  // Everything a grocery checkout charges, worked out once for both the quote
  // and the real order so the app never shows a price the order won't use.
  private async priceGroceryCart(customerId: string, dto: CreateGroceryOrderDto) {
    const [address] = await this.db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, dto.deliveryAddressId), eq(addresses.userId, customerId)))
      .limit(1);
    if (!address) throw new BadRequestException('Delivery address not found');
    if (!address.lat || !address.lng) {
      throw new BadRequestException(
        'Your delivery address is missing location coordinates — please edit and re-save your address',
      );
    }

    const candidate = await this.allocation.findBestVendor(dto.items, address.lat, address.lng, [], customerId);
    if (!candidate) {
      throw new BadRequestException(
        'No vendor can currently fulfill this cart within your delivery area — try adjusting your cart or address',
      );
    }

    const subtotal = dto.items.reduce(
      (sum, line) => sum + (candidate.unitPrices.get(line.productId) ?? 0) * line.qty,
      0,
    );

    // Resolved and snapshotted once, here, at order-creation time — never
    // re-derived later (TRD Section 3.5: a later revenue_config change
    // must never retroactively alter an already-placed order). Category
    // scope uses the first line's product category as a pragmatic
    // simplification — a cart can span categories within one vendor, and
    // there's no single "the" category to resolve against otherwise;
    // flagged in CLAUDE.md, not silently assumed correct for every cart.
    const [firstProduct] = await this.db.select().from(products).where(eq(products.id, dto.items[0].productId)).limit(1);
    // Rules are set on Laoji categories; a store's own copy of one counts as it.
    const revenueCategoryId = firstProduct ? await this.catalog.customerCategoryId(firstProduct.categoryId) : null;
    const revenue = await this.revenueConfig.resolve(candidate.vendorId, revenueCategoryId);
    const distanceKm = candidate.distance ?? 1;
    const pricing = await this.priceTotals(customerId, subtotal, distanceKm, revenue, dto.couponCode, candidate.vendorId, address);
    return { candidate, revenue, ...pricing };
  }

  // Delivery fee, minimum order and voucher on top of an item subtotal.
  // couponCode: a code applies that voucher; undefined (field left out) lets
  // an eligible welcome voucher apply itself; '' means "no voucher".
  private async priceTotals(
    customerId: string,
    subtotal: number,
    distanceKm: number,
    revenue: ResolvedRevenueConfig,
    couponCode: string | undefined,
    vendorId: string | undefined,
    dropoff: { lat: number; lng: number },
  ) {
    // The drop must be inside an active service area (admin → Service areas).
    const area = await this.serviceAreas.assertCovered(dropoff.lat, dropoff.lng);
    const pricingSettings = await this.pricing.getSettings();
    // The outer-zone ring is measured from the covering area's centre.
    const centre = area ?? { centerLat: DEFAULT_PICKUP.lat, centerLng: DEFAULT_PICKUP.lng };
    const outerZone =
      haversineKm(centre.centerLat, centre.centerLng, dropoff.lat, dropoff.lng) > pricingSettings.outerZoneRadiusKm;
    // A customer's first few orders within the admin-set distance get free delivery.
    // Otherwise the admin's km ranges set the fee (revenue-config fees if none are saved).
    const offer = await this.newCustomerDelivery.offerFor(customerId, distanceKm);
    // Min order, free-delivery threshold and fee all come from admin-set bands.
    const quote = await this.pricing.deliveryQuote({ revenue, distanceKm, subtotal, outerZone, offerApplied: offer.applied });
    revenue = quote.revenue;
    const deliveryFee = quote.deliveryFee;
    const ctx = { subtotal, deliveryFee, userId: customerId, vendorId, noFreeDeliveryVoucher: outerZone };
    let code = couponCode?.trim().toUpperCase() ?? '';
    let autoApplied = false;
    let coupon = code ? await this.coupons.evaluate(code, ctx) : null;
    if (couponCode === undefined && subtotal >= revenue.minOrderValue) {
      const auto = await this.coupons.findAutoApply(ctx);
      if (auto) {
        code = auto.code;
        coupon = auto.evaluation;
        autoApplied = true;
      }
    }
    const discount = coupon?.valid ? coupon.discount : 0;
    return {
      subtotal,
      distanceKm: roundKm(distanceKm),
      deliveryFee,
      discount,
      total: Math.max(0, subtotal + deliveryFee - discount),
      freeDeliveryApplied: offer.applied,
      freeDeliveriesLeft: offer.remaining,
      minOrderValue: revenue.minOrderValue,
      freeDeliveryThreshold: revenue.freeDeliveryThreshold,
      coupon: coupon
        ? { code, valid: coupon.valid, message: coupon.message, autoApplied, details: coupon.coupon ?? null }
        : null,
    };
  }

  private toQuote(p: Awaited<ReturnType<OrderService['priceTotals']>>) {
    // A free-delivery voucher already zeroes the fee, so "add ₹X more for
    // free delivery" would be misleading.
    const deliveryAlreadyFree =
      p.deliveryFee <= 0 || (!!p.coupon?.valid && p.coupon.details?.discountType === 'free_delivery');
    return {
      ...p,
      belowMinimum: p.subtotal < p.minOrderValue,
      amountToMinimum: Math.max(0, p.minOrderValue - p.subtotal),
      amountToFreeDelivery: deliveryAlreadyFree ? 0 : Math.max(0, p.freeDeliveryThreshold - p.subtotal),
    };
  }

  // Checkout refuses what the quote would have flagged.
  private assertOrderable(p: Awaited<ReturnType<OrderService['priceTotals']>>) {
    if (p.subtotal < p.minOrderValue) {
      throw new BadRequestException(
        `Minimum order is ₹${p.minOrderValue} — add ₹${p.minOrderValue - p.subtotal} more to place this order`,
      );
    }
    if (p.coupon && !p.coupon.valid) {
      throw new BadRequestException(p.coupon.message);
    }
  }

  async quoteGroceryOrder(customerId: string, dto: CreateGroceryOrderDto) {
    const { candidate: _candidate, revenue: _revenue, ...pricing } = await this.priceGroceryCart(customerId, dto);
    return this.toQuote(pricing);
  }

  async quoteFoodOrder(customerId: string, dto: CreateFoodOrderDto) {
    const { pricing } = await this.priceFoodCart(customerId, dto);
    return this.toQuote(pricing);
  }

  async createGroceryOrder(customerId: string, dto: CreateGroceryOrderDto, actor?: { userId: string; role: 'admin' }) {
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const [existing] = await this.db
        .select()
        .from(groceryOrders)
        .where(and(eq(groceryOrders.customerId, customerId), eq(groceryOrders.idempotencyKey, idempotencyKey)))
        .limit(1);
      if (existing) {
        return this.getGroceryOrder(existing.id, { userId: customerId, role: 'customer' });
      }
    } else {
      const fiveSecondsAgo = new Date(Date.now() - 5000);
      const [recentPlaced] = await this.db
        .select()
        .from(groceryOrders)
        .where(
          and(
            eq(groceryOrders.customerId, customerId),
            eq(groceryOrders.deliveryAddressId, dto.deliveryAddressId),
            eq(groceryOrders.status, 'placed'),
            gte(groceryOrders.createdAt, fiveSecondsAgo),
          ),
        )
        .orderBy(desc(groceryOrders.createdAt))
        .limit(1);
      if (recentPlaced) {
        return this.getGroceryOrder(recentPlaced.id, { userId: customerId, role: 'customer' });
      }
    }

    const priced = await this.priceGroceryCart(customerId, dto);
    this.assertOrderable(priced);
    const { candidate, revenue, subtotal, deliveryFee, discount, total } = priced;
    const commissionPct = revenue.commissionPct;
    const commissionType: 'percentage' | 'fixed' = revenue.commissionType === 'fixed' ? 'fixed' : 'percentage';
    const commissionFixed = commissionType === 'fixed' ? (revenue.commissionFixed ?? 0) : null;

    const productIds = dto.items.map((i) => i.productId);
    const vpRows = productIds.length
      ? await this.db
          .select({
            productId: vendorProducts.productId,
            commissionPct: vendorProducts.commissionPct,
            commissionType: vendorProducts.commissionType,
            commissionFixed: vendorProducts.commissionFixed,
          })
          .from(vendorProducts)
          .where(and(eq(vendorProducts.vendorId, candidate.vendorId), inArray(vendorProducts.productId, productIds)))
      : [];
    const vpCommMap = new Map(vpRows.map((r) => [r.productId, r]));

    let calculatedPlatformCommission = 0;
    let defaultSubtotal = 0;
    let anyDefaultItem = false;
    for (const line of dto.items) {
      const lineSubtotal = (candidate.unitPrices.get(line.productId) ?? 0) * line.qty;
      const custom = vpCommMap.get(line.productId);
      if (custom?.commissionType === 'fixed' && custom.commissionFixed != null) {
        calculatedPlatformCommission += custom.commissionFixed * line.qty;
      } else if (custom?.commissionPct != null) {
        const effectiveRate = custom.commissionPct > 1 ? custom.commissionPct / 100 : custom.commissionPct;
        calculatedPlatformCommission += lineSubtotal * effectiveRate;
      } else {
        anyDefaultItem = true;
        defaultSubtotal += lineSubtotal;
      }
    }
    if (anyDefaultItem) {
      if (commissionType === 'fixed') {
        calculatedPlatformCommission += commissionFixed ?? 0;
      } else {
        calculatedPlatformCommission += defaultSubtotal * commissionPct;
      }
    }

    try {
      const [order] = await this.db
        .insert(groceryOrders)
        .values({
          customerId,
          idempotencyKey,
          status: 'placed',
          subtotal,
          deliveryFee,
          platformCommission: Math.round(calculatedPlatformCommission * 100) / 100,
          commissionPct,
          commissionType,
          commissionFixed,
          couponCode: priced.coupon?.code ?? null,
          discount,
          total,
          instructions: dto.instructions ?? null,
          vendorId: candidate.vendorId,
          deliveryAddressId: dto.deliveryAddressId,
        })
        .returning();

      if (order.couponCode) {
        await this.recordPendingAffiliateCommission(order, 'grocery');
      }

      await this.db.insert(groceryOrderItems).values(
        dto.items.map((line) => ({
          groceryOrderId: order.id,
          productId: line.productId,
          qty: line.qty,
          unitPrice: candidate.unitPrices.get(line.productId) ?? 0,
        })),
      );

      await this.db.insert(orderStatusHistory).values({
        groceryOrderId: order.id,
        status: 'placed',
        actorRole: actor?.role ?? 'customer',
        changedBy: actor?.userId ?? customerId,
      });

      // Record vendor discount redemption if applicable
      const vDiscounts = await this.vendorDiscounts.getActiveDiscountsForVendor(candidate.vendorId, customerId);
      const redeemedDiscountIds = new Set<string>();
      for (const line of dto.items) {
        const disc = this.vendorDiscounts.calculateItemDiscount(0, vDiscounts, { productId: line.productId });
        if (disc.discountApplied && !redeemedDiscountIds.has(disc.discountApplied.id)) {
          redeemedDiscountIds.add(disc.discountApplied.id);
          await this.vendorDiscounts.recordRedemption(disc.discountApplied.id, candidate.vendorId, customerId, order.id);
        }
      }

      // Customer and vendor notifications are deferred until payment is satisfied
      // (UPI paid or Cash on Delivery selected), so neither party receives false alerts for unpaid/abandoned checkouts.
      return this.getGroceryOrder(order.id, { userId: customerId, role: 'customer' });
    } catch (err: any) {
      if (
        idempotencyKey &&
        (err?.code === '23505' ||
          err?.message?.includes('grocery_orders_customer_idempotency_idx') ||
          err?.message?.includes('idempotency'))
      ) {
        const [existing] = await this.db
          .select()
          .from(groceryOrders)
          .where(and(eq(groceryOrders.customerId, customerId), eq(groceryOrders.idempotencyKey, idempotencyKey)))
          .limit(1);
        if (existing) {
          return this.getGroceryOrder(existing.id, { userId: customerId, role: 'customer' });
        }
      }
      throw err;
    }
  }

  private async priceFoodCart(customerId: string, dto: CreateFoodOrderDto) {
    const [address] = await this.db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, dto.deliveryAddressId), eq(addresses.userId, customerId)))
      .limit(1);
    if (!address) throw new BadRequestException('Delivery address not found');
    if (!address.lat || !address.lng) {
      throw new BadRequestException(
        'Your delivery address is missing location coordinates — please edit and re-save your address',
      );
    }

    const [restaurant] = await this.db.select().from(restaurants).where(eq(restaurants.id, dto.restaurantId)).limit(1);
    if (!restaurant) throw new BadRequestException('Restaurant not available');
    // Post-Phase-11 MVP-completion pass (Business Hours) — restaurant.isOpen
    // alone can go stale against the real weekly schedule (it's only
    // manually toggled), so the vendor's actual current status decides
    // whether checkout is allowed, not just the stored column.
    const [restaurantVendor] = await this.db.select().from(vendors).where(eq(vendors.id, restaurant.vendorId)).limit(1);
    if (!restaurant.isOpen || !restaurantVendor || !isVendorOpenNow(restaurantVendor)) {
      throw new BadRequestException('This restaurant is currently closed and not accepting new orders');
    }
    // Same radius rule as customer browse and grocery allocation: only a
    // restaurant whose delivery radius covers the address can take the order.
    const distanceKm = haversineKm(address.lat, address.lng, restaurantVendor.pickupLat, restaurantVendor.pickupLng);
    if (distanceKm > restaurantVendor.radiusKm) {
      throw new BadRequestException(
        `This restaurant doesn't deliver to your address (${roundKm(distanceKm)} km away, delivers within ${restaurantVendor.radiusKm} km)`,
      );
    }

    const menuItemIds = dto.items.map((i) => i.menuItemId);
    const items = await this.db.select().from(menuItems).where(inArray(menuItems.id, menuItemIds));

    // Single-restaurant-per-order, enforced server-side (TRD Section 4.2) —
    // every item's menu_category must trace back to the requested
    // restaurant, not just whatever the client claims restaurantId is.
    const catIds = [...new Set(items.map((i) => i.menuCategoryId))];
    const cats = catIds.length
      ? await this.db.select().from(menuCategories).where(inArray(menuCategories.id, catIds))
      : [];
    const catByI = new Map(cats.map((c) => [c.id, c]));

    if (items.length !== menuItemIds.length) {
      throw new BadRequestException('One or more menu items not found');
    }
    const foreignItem = items.find((item) => catByI.get(item.menuCategoryId)?.restaurantId !== dto.restaurantId);
    if (foreignItem) {
      throw new BadRequestException(
        `Menu item "${foreignItem.name}" does not belong to this restaurant — an order can only contain items from one restaurant`,
      );
    }
    // Every item has to be orderable now: switched on by the restaurant, and
    // inside one of its meal slots if it's tagged with any.
    const timings = effectiveMealTimings(restaurant.mealTimings);
    const now = new Date();
    for (const item of items) {
      if (!item.isAvailable) {
        throw new BadRequestException(`"${item.name}" is currently unavailable`);
      }
      if (!isServedNow(item.mealSlots, timings, now)) {
        throw new BadRequestException(
          `"${item.name}" is only served during ${describeMealSlots(item.mealSlots ?? [], timings)}`,
        );
      }
    }

    const itemById = new Map(items.map((i) => [i.id, i]));
    const variantIds = dto.items.map((i) => i.variantId).filter((id): id is string => !!id);
    const addonIds = dto.items.flatMap((i) => i.addonIds ?? []);
    const variantRows = variantIds.length
      ? await this.db.select().from(menuItemVariants).where(inArray(menuItemVariants.id, variantIds))
      : [];
    const addonRows = addonIds.length
      ? await this.db.select().from(menuItemAddons).where(inArray(menuItemAddons.id, addonIds))
      : [];
    const variantById = new Map(variantRows.map((v) => [v.id, v]));
    const addonById = new Map(addonRows.map((a) => [a.id, a]));

    const vDiscounts = await this.vendorDiscounts.getActiveDiscountsForVendor(restaurant.vendorId, customerId);

    let subtotal = 0;
    const orderItemRows = dto.items.map((line) => {
      const item = itemById.get(line.menuItemId)!;
      const disc = this.vendorDiscounts.calculateItemDiscount(item.price, vDiscounts, { menuItemId: line.menuItemId });
      const variant = line.variantId ? variantById.get(line.variantId) : undefined;
      const selectedAddons = (line.addonIds ?? []).map((id) => addonById.get(id)).filter((a): a is NonNullable<typeof a> => !!a);
      const unitPrice = disc.price + (variant?.priceDelta ?? 0) + selectedAddons.reduce((s, a) => s + a.price, 0);
      subtotal += unitPrice * line.qty;
      return {
        menuItemId: line.menuItemId,
        qty: line.qty,
        unitPrice,
        addonsJson: {
          variant: variant ? { id: variant.id, name: variant.name, priceDelta: variant.priceDelta } : null,
          addons: selectedAddons.map((a) => ({ id: a.id, name: a.name, price: a.price })),
        },
      };
    });

    // No category-scope resolution for food — menu items use restaurants'
    // own `menu_categories`, a different table from the `categories`
    // product-catalog uses that revenue_config's category scope refers
    // to; vendor-scope (falling back to global) is what applies here.
    const revenue = await this.revenueConfig.resolve(restaurant.vendorId, null);
    const pricing = await this.priceTotals(customerId, subtotal, distanceKm, revenue, dto.couponCode, restaurant.vendorId, address);
    return { revenue, orderItemRows, pricing };
  }

  async createFoodOrder(customerId: string, dto: CreateFoodOrderDto, actor?: { userId: string; role: 'admin' }) {
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const [existing] = await this.db
        .select()
        .from(foodOrders)
        .where(and(eq(foodOrders.customerId, customerId), eq(foodOrders.idempotencyKey, idempotencyKey)))
        .limit(1);
      if (existing) {
        return this.getFoodOrder(existing.id, { userId: customerId, role: 'customer' });
      }
    } else {
      const fiveSecondsAgo = new Date(Date.now() - 5000);
      const [recentPlaced] = await this.db
        .select()
        .from(foodOrders)
        .where(
          and(
            eq(foodOrders.customerId, customerId),
            eq(foodOrders.restaurantId, dto.restaurantId),
            eq(foodOrders.deliveryAddressId, dto.deliveryAddressId),
            eq(foodOrders.status, 'placed'),
            gte(foodOrders.createdAt, fiveSecondsAgo),
          ),
        )
        .orderBy(desc(foodOrders.createdAt))
        .limit(1);
      if (recentPlaced) {
        return this.getFoodOrder(recentPlaced.id, { userId: customerId, role: 'customer' });
      }
    }

    const { revenue, orderItemRows, pricing } = await this.priceFoodCart(customerId, dto);
    this.assertOrderable(pricing);
    const { subtotal, deliveryFee, discount, total } = pricing;
    const commissionPct = revenue.commissionPct;
    const commissionType: 'percentage' | 'fixed' = revenue.commissionType === 'fixed' ? 'fixed' : 'percentage';
    const commissionFixed = commissionType === 'fixed' ? (revenue.commissionFixed ?? 0) : null;

    const menuItemIds = orderItemRows.map((i) => i.menuItemId);
    const miRows = menuItemIds.length
      ? await this.db
          .select({
            id: menuItems.id,
            commissionPct: menuItems.commissionPct,
            commissionType: menuItems.commissionType,
            commissionFixed: menuItems.commissionFixed,
          })
          .from(menuItems)
          .where(inArray(menuItems.id, menuItemIds))
      : [];
    const miCommMap = new Map(miRows.map((r) => [r.id, r]));

    let calculatedPlatformCommission = 0;
    let defaultSubtotal = 0;
    let anyDefaultItem = false;
    for (const row of orderItemRows) {
      const lineSubtotal = row.unitPrice * row.qty;
      const custom = miCommMap.get(row.menuItemId);
      if (custom?.commissionType === 'fixed' && custom.commissionFixed != null) {
        calculatedPlatformCommission += custom.commissionFixed * row.qty;
      } else if (custom?.commissionPct != null) {
        const effectiveRate = custom.commissionPct > 1 ? custom.commissionPct / 100 : custom.commissionPct;
        calculatedPlatformCommission += lineSubtotal * effectiveRate;
      } else {
        anyDefaultItem = true;
        defaultSubtotal += lineSubtotal;
      }
    }
    if (anyDefaultItem) {
      if (commissionType === 'fixed') {
        calculatedPlatformCommission += commissionFixed ?? 0;
      } else {
        calculatedPlatformCommission += defaultSubtotal * commissionPct;
      }
    }

    try {
      const [order] = await this.db
        .insert(foodOrders)
        .values({
          customerId,
          idempotencyKey,
          status: 'placed',
          subtotal,
          deliveryFee,
          platformCommission: Math.round(calculatedPlatformCommission * 100) / 100,
          commissionPct,
          commissionType,
          commissionFixed,
          couponCode: pricing.coupon?.code ?? null,
          discount,
          total,
          instructions: dto.instructions ?? null,
          restaurantId: dto.restaurantId,
          deliveryAddressId: dto.deliveryAddressId,
        })
        .returning();

      if (order.couponCode) {
        await this.recordPendingAffiliateCommission(order, 'food');
      }

      await this.db.insert(foodOrderItems).values(orderItemRows.map((r) => ({ ...r, foodOrderId: order.id })));

      await this.db.insert(orderStatusHistory).values({
        foodOrderId: order.id,
        status: 'placed',
        actorRole: actor?.role ?? 'customer',
        changedBy: actor?.userId ?? customerId,
      });

      // Record vendor discount redemption
      const [rest] = await this.db.select({ vendorId: restaurants.vendorId }).from(restaurants).where(eq(restaurants.id, dto.restaurantId)).limit(1);
      if (rest) {
        const vDiscounts = await this.vendorDiscounts.getActiveDiscountsForVendor(rest.vendorId, customerId);
        const redeemedDiscountIds = new Set<string>();
        for (const line of dto.items) {
          const disc = this.vendorDiscounts.calculateItemDiscount(0, vDiscounts, { menuItemId: line.menuItemId });
          if (disc.discountApplied && !redeemedDiscountIds.has(disc.discountApplied.id)) {
            redeemedDiscountIds.add(disc.discountApplied.id);
            await this.vendorDiscounts.recordRedemption(disc.discountApplied.id, rest.vendorId, customerId, order.id);
          }
        }
      }

      // Customer and vendor notifications are deferred until payment is satisfied
      // (UPI paid or Cash on Delivery selected), so neither party receives false alerts for unpaid/abandoned checkouts.
      return this.getFoodOrder(order.id, { userId: customerId, role: 'customer' });
    } catch (err: any) {
      if (
        idempotencyKey &&
        (err?.code === '23505' ||
          err?.message?.includes('food_orders_customer_idempotency_idx') ||
          err?.message?.includes('idempotency'))
      ) {
        const [existing] = await this.db
          .select()
          .from(foodOrders)
          .where(and(eq(foodOrders.customerId, customerId), eq(foodOrders.idempotencyKey, idempotencyKey)))
          .limit(1);
        if (existing) {
          return this.getFoodOrder(existing.id, { userId: customerId, role: 'customer' });
        }
      }
      throw err;
    }
  }

  // ---------- Customer: read own orders ----------

  async listMyGroceryOrders(customerId: string) {
    const orders = await this.db
      .select()
      .from(groceryOrders)
      .where(eq(groceryOrders.customerId, customerId))
      .orderBy(desc(groceryOrders.createdAt));
    return this.attachGroceryItems(orders);
  }

  async listMyFoodOrders(customerId: string) {
    const orders = await this.db
      .select()
      .from(foodOrders)
      .where(eq(foodOrders.customerId, customerId))
      .orderBy(desc(foodOrders.createdAt));
    return this.attachFoodItems(orders);
  }

  async getGroceryOrder(id: string, requester: { userId: string; role: string }) {
    const [order] = await this.db.select().from(groceryOrders).where(eq(groceryOrders.id, id)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (requester.role === 'vendor' && !this.payments.isSatisfied(order.paymentStatus)) {
      throw new NotFoundException('Order not found');
    }
    await this.assertOrderAccess(order.customerId, order.vendorId, requester);

    const items = await this.db
      .select({
        id: groceryOrderItems.id,
        groceryOrderId: groceryOrderItems.groceryOrderId,
        productId: groceryOrderItems.productId,
        qty: groceryOrderItems.qty,
        unitPrice: groceryOrderItems.unitPrice,
        name: products.name,
        imageUrl: products.imageUrl,
        unit: products.unit,
        size: products.size,
      })
      .from(groceryOrderItems)
      .leftJoin(products, eq(groceryOrderItems.productId, products.id))
      .where(eq(groceryOrderItems.groceryOrderId, id));
    const history = await this.db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.groceryOrderId, id))
      .orderBy(orderStatusHistory.changedAt);
    const customer = await this.customerSummary(order.customerId, order.deliveryAddressId, requester.role);
    const deliveryPartner = await this.getDeliveryPartnerSummary(order.deliveryPartnerId);
    const [rating] = await this.db
      .select()
      .from(foodOrderRatings)
      .where(eq(foodOrderRatings.groceryOrderId, id))
      .limit(1);
    const [vendorRow] = order.vendorId
      ? await this.db
          .select({ id: vendors.id, businessName: vendors.businessName, phone: users.phone })
          .from(vendors)
          .leftJoin(users, eq(vendors.userId, users.id))
          .where(eq(vendors.id, order.vendorId))
          .limit(1)
      : [null];
    const vendorSummary = vendorRow
      ? { id: vendorRow.id, name: vendorRow.businessName, phone: vendorRow.phone || '' }
      : null;

    const paymentRecords = await this.db
      .select()
      .from(payments)
      .where(eq(payments.groceryOrderId, id))
      .orderBy(desc(payments.createdAt));

    let walletAmount = Number(order.walletAmount || 0);
    const total = Number(order.total || 0);
    const remaining = Math.max(0, Math.round((total - walletAmount) * 100) / 100);
    const latestP = paymentRecords[0];

    let codAmount = 0;
    let upiAmount = 0;

    if (order.paymentMethod === 'wallet' || (walletAmount >= total && total > 0)) {
      walletAmount = total;
    } else if (order.paymentMethod === 'cod' || latestP?.provider === 'cod' || order.paymentStatus === 'pending_cod' || order.paymentStatus === 'collected') {
      codAmount = latestP ? latestP.amount : remaining;
    } else {
      upiAmount = latestP ? latestP.amount : remaining;
    }

    const paymentBreakdown = {
      total,
      walletAmount,
      upiAmount,
      codAmount,
      paymentMethod: order.paymentMethod || (codAmount > 0 ? 'cod' : upiAmount > 0 ? 'upi' : walletAmount > 0 ? 'wallet' : 'unknown'),
      paymentStatus: order.paymentStatus,
      isSplitPayment: walletAmount > 0 && (upiAmount > 0 || codAmount > 0),
    };

    return this.withOtpVisibility(
      {
        ...order,
        items,
        history: await this.enrichHistory(history, requester.role),
        customer,
        deliveryPartner,
        vendor: vendorSummary,
        vendorName: vendorSummary?.name || '',
        vendorPhone: vendorSummary?.phone || '',
        myRating: rating ?? null,
        payments: paymentRecords,
        paymentBreakdown,
      },
      requester,
    );
  }

  async getFoodOrder(id: string, requester: { userId: string; role: string }) {
    const [order] = await this.db.select().from(foodOrders).where(eq(foodOrders.id, id)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (requester.role === 'vendor' && !this.payments.isSatisfied(order.paymentStatus)) {
      throw new NotFoundException('Order not found');
    }
    const [restaurant] = await this.db.select().from(restaurants).where(eq(restaurants.id, order.restaurantId)).limit(1);
    await this.assertOrderAccess(order.customerId, restaurant?.vendorId, requester);

    const items = await this.db
      .select({
        id: foodOrderItems.id,
        foodOrderId: foodOrderItems.foodOrderId,
        menuItemId: foodOrderItems.menuItemId,
        qty: foodOrderItems.qty,
        unitPrice: foodOrderItems.unitPrice,
        addonsJson: foodOrderItems.addonsJson,
        name: menuItems.name,
        imageUrl: menuItems.imageUrl,
      })
      .from(foodOrderItems)
      .leftJoin(menuItems, eq(foodOrderItems.menuItemId, menuItems.id))
      .where(eq(foodOrderItems.foodOrderId, id));
    const history = await this.db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.foodOrderId, id))
      .orderBy(orderStatusHistory.changedAt);
    const customer = await this.customerSummary(order.customerId, order.deliveryAddressId, requester.role);
    const deliveryPartner = await this.getDeliveryPartnerSummary(order.deliveryPartnerId);
    const [rating] = await this.db.select().from(foodOrderRatings).where(eq(foodOrderRatings.foodOrderId, id)).limit(1);
    const [restaurantRow] = order.restaurantId
      ? await this.db
          .select({ id: restaurants.id, name: restaurants.name, vendorId: restaurants.vendorId, phone: users.phone })
          .from(restaurants)
          .leftJoin(vendors, eq(restaurants.vendorId, vendors.id))
          .leftJoin(users, eq(vendors.userId, users.id))
          .where(eq(restaurants.id, order.restaurantId))
          .limit(1)
      : [null];
    const vendorSummary = restaurantRow
      ? { id: restaurantRow.id, name: restaurantRow.name, vendorId: restaurantRow.vendorId, phone: restaurantRow.phone || '' }
      : null;

    const paymentRecords = await this.db
      .select()
      .from(payments)
      .where(eq(payments.foodOrderId, id))
      .orderBy(desc(payments.createdAt));

    let walletAmount = Number(order.walletAmount || 0);
    const total = Number(order.total || 0);
    const remaining = Math.max(0, Math.round((total - walletAmount) * 100) / 100);
    const latestP = paymentRecords[0];

    let codAmount = 0;
    let upiAmount = 0;

    if (order.paymentMethod === 'wallet' || (walletAmount >= total && total > 0)) {
      walletAmount = total;
    } else if (order.paymentMethod === 'cod' || latestP?.provider === 'cod' || order.paymentStatus === 'pending_cod' || order.paymentStatus === 'collected') {
      codAmount = latestP ? latestP.amount : remaining;
    } else {
      upiAmount = latestP ? latestP.amount : remaining;
    }

    const paymentBreakdown = {
      total,
      walletAmount,
      upiAmount,
      codAmount,
      paymentMethod: order.paymentMethod || (codAmount > 0 ? 'cod' : upiAmount > 0 ? 'upi' : walletAmount > 0 ? 'wallet' : 'unknown'),
      paymentStatus: order.paymentStatus,
      isSplitPayment: walletAmount > 0 && (upiAmount > 0 || codAmount > 0),
    };

    return this.withOtpVisibility(
      {
        ...order,
        items,
        history: await this.enrichHistory(history, requester.role),
        customer,
        deliveryPartner,
        vendor: vendorSummary,
        vendorName: vendorSummary?.name || '',
        vendorPhone: vendorSummary?.phone || '',
        myRating: rating ?? null,
        payments: paymentRecords,
        paymentBreakdown,
      },
      requester,
    );
  }

  // Post-Phase-11 MVP-completion pass (Ratings). Only the customer who
  // placed the order can rate it, only once it's genuinely `delivered`
  // (not e.g. right after placing), and only once ever — food only, per
  // PRD Section 5's "Food: ... ratings" row (grocery has no ratings
  // concept anywhere in the PRD/TRD).
  //
  // Grocery orders are rated the same way (rateGroceryOrder below): the
  // customer is rating the vendor, whichever kind of order it was.
  async rateFoodOrder(customerId: string, foodOrderId: string, dto: { rating: number; comment?: string }) {
    const [order] = await this.db.select().from(foodOrders).where(eq(foodOrders.id, foodOrderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId !== customerId) throw new ForbiddenException('Not your order');
    if (order.status !== 'delivered') throw new BadRequestException('Order has not been delivered yet');

    const [existing] = await this.db.select().from(foodOrderRatings).where(eq(foodOrderRatings.foodOrderId, foodOrderId)).limit(1);
    if (existing) throw new BadRequestException('Order already rated');

    const [row] = await this.db
      .insert(foodOrderRatings)
      .values({
        foodOrderId,
        customerId,
        restaurantId: order.restaurantId,
        rating: dto.rating,
        comment: dto.comment,
      })
      .returning();

    await this.catalog.recalcRestaurantRating(order.restaurantId);
    return row;
  }

  async rateGroceryOrder(customerId: string, groceryOrderId: string, dto: { rating: number; comment?: string }) {
    const [order] = await this.db.select().from(groceryOrders).where(eq(groceryOrders.id, groceryOrderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId !== customerId) throw new ForbiddenException('Not your order');
    if (order.status !== 'delivered') throw new BadRequestException('Order has not been delivered yet');
    if (!order.vendorId) throw new BadRequestException('This order has no vendor to rate');

    const [existing] = await this.db
      .select()
      .from(foodOrderRatings)
      .where(eq(foodOrderRatings.groceryOrderId, groceryOrderId))
      .limit(1);
    if (existing) throw new BadRequestException('Order already rated');

    // The vendor's storefront rating lives on its restaurants row (one per vendor).
    const restaurant = await this.catalog.getOrCreateRestaurant(order.vendorId);
    const [row] = await this.db
      .insert(foodOrderRatings)
      .values({
        groceryOrderId,
        customerId,
        restaurantId: restaurant.id,
        rating: dto.rating,
        comment: dto.comment,
      })
      .returning();

    await this.catalog.recalcRestaurantRating(restaurant.id);
    return row;
  }

  // The delivery OTP is a doorstep-verification secret the customer reads
  // out loud — it must never be visible to the vendor, delivery partner
  // (they're the one entering it, not seeing it) or admin, only the
  // customer whose order it is.
  private withOtpVisibility<T extends { deliveryOtp: string | null }>(
    order: T,
    requester: { userId: string; role: string },
  ): T {
    if (requester.role === 'customer') return order;
    return { ...order, deliveryOtp: null };
  }

  // For the Admin timeline (TRD Section 9.4) — "who did this" per entry.
  // When viewed by a vendor, customer/user phone numbers are redacted.
  private async enrichHistory(history: (typeof orderStatusHistory.$inferSelect)[], requesterRole?: string) {
    const userIds = [...new Set(history.map((h) => h.changedBy).filter((id): id is string => !!id))];
    const userRows = userIds.length ? await this.db.select().from(users).where(inArray(users.id, userIds)) : [];
    const userById = new Map(userRows.map((u) => [u.id, u]));

    const vendorUserIds = userRows.filter((u) => u.role === 'vendor').map((u) => u.id);
    const vendorRows = vendorUserIds.length
      ? await this.db.select().from(vendors).where(inArray(vendors.userId, vendorUserIds))
      : [];
    const vendorByUserId = new Map(vendorRows.map((v) => [v.userId, v]));

    const isVendor = requesterRole === 'vendor';

    return history.map((h) => {
      let actorName = 'Automated';
      if (h.changedBy) {
        const user = userById.get(h.changedBy);
        if (isVendor) {
          if (h.actorRole === 'vendor') {
            actorName = vendorByUserId.get(h.changedBy)?.businessName ?? 'Vendor';
          } else if (h.actorRole === 'customer') {
            actorName = 'Customer';
          } else {
            actorName = user?.name || 'Delivery Partner';
          }
        } else {
          actorName =
            h.actorRole === 'vendor'
              ? (vendorByUserId.get(h.changedBy)?.businessName ?? user?.phone ?? 'Vendor')
              : (user?.phone ?? user?.email ?? 'User');
        }
      }
      return { ...h, actorName };
    });
  }

  private async getDeliveryPartnerSummary(deliveryPartnerId: string | null) {
    if (!deliveryPartnerId) return null;
    const [partner] = await this.db.select().from(deliveryPartners).where(eq(deliveryPartners.id, deliveryPartnerId)).limit(1);
    if (!partner) return null;
    const [user] = await this.db.select().from(users).where(eq(users.id, partner.userId)).limit(1);
    return {
      id: partner.id,
      name: user?.name || 'Delivery Partner',
      phone: user?.phone || '',
      vehicleType: partner.vehicleType || 'Bike',
    };
  }

  private async customerSummary(customerId: string, deliveryAddressId: string, requesterRole?: string) {
    const [user] = await this.db.select().from(users).where(eq(users.id, customerId)).limit(1);
    const [address] = await this.db.select().from(addresses).where(eq(addresses.id, deliveryAddressId)).limit(1);
    const isVendor = requesterRole === 'vendor';
    return {
      name: isVendor ? 'Customer' : (user?.name || user?.phone || 'Customer'),
      phone: isVendor ? '' : (user?.phone ?? ''),
      line1: isVendor ? '' : (address?.formattedAddress ?? ''),
      area: '',
      city: '',
    };
  }

  private async assertOrderAccess(customerId: string, orderVendorId: string | null | undefined, requester: { userId: string; role: string }) {
    if (requester.role === 'admin') return;
    if (requester.role === 'customer' && requester.userId === customerId) return;
    if (requester.role === 'vendor') {
      const vendor = await this.catalog.getVendorByUserId(requester.userId);
      if (vendor && orderVendorId === vendor.id) return;
    }
    throw new ForbiddenException('Not your order');
  }

  // ---------- Vendor: grocery ----------

  /** List views show item count/first item name (vendor OrderCard) — attach items, skip full customer/history. */
  private async attachGroceryItems<T extends { id: string; deliveryPartnerId?: string | null }>(orders: T[]) {
    if (orders.length === 0) return orders.map((o) => ({ ...o, items: [] }));
    const ids = orders.map((o) => o.id);
    const items = await this.db
      .select({
        id: groceryOrderItems.id,
        groceryOrderId: groceryOrderItems.groceryOrderId,
        productId: groceryOrderItems.productId,
        qty: groceryOrderItems.qty,
        unitPrice: groceryOrderItems.unitPrice,
        name: products.name,
        imageUrl: products.imageUrl,
        unit: products.unit,
        size: products.size,
      })
      .from(groceryOrderItems)
      .leftJoin(products, eq(groceryOrderItems.productId, products.id))
      .where(inArray(groceryOrderItems.groceryOrderId, ids));
    const partnerIds = [...new Set(orders.map((o) => o.deliveryPartnerId).filter((id): id is string => !!id))];
    const partnerMap = new Map<string, any>();
    if (partnerIds.length > 0) {
      const partners = await this.db.select().from(deliveryPartners).where(inArray(deliveryPartners.id, partnerIds));
      const userIds = partners.map((p) => p.userId);
      const partnerUsers = userIds.length ? await this.db.select().from(users).where(inArray(users.id, userIds)) : [];
      const userMap = new Map(partnerUsers.map((u) => [u.id, u]));
      for (const p of partners) {
        const u = userMap.get(p.userId);
        partnerMap.set(p.id, {
          id: p.id,
          name: u?.name || 'Delivery Partner',
          phone: u?.phone || '',
          vehicleType: p.vehicleType || 'Bike',
        });
      }
    }
    return orders.map((o) => ({
      ...o,
      items: items.filter((i) => i.groceryOrderId === o.id),
      deliveryPartner: o.deliveryPartnerId ? partnerMap.get(o.deliveryPartnerId) ?? null : null,
    }));
  }

  private async attachFoodItems<T extends { id: string; deliveryPartnerId?: string | null }>(orders: T[]) {
    if (orders.length === 0) return orders.map((o) => ({ ...o, items: [] }));
    const ids = orders.map((o) => o.id);
    const items = await this.db
      .select({
        id: foodOrderItems.id,
        foodOrderId: foodOrderItems.foodOrderId,
        menuItemId: foodOrderItems.menuItemId,
        qty: foodOrderItems.qty,
        unitPrice: foodOrderItems.unitPrice,
        addonsJson: foodOrderItems.addonsJson,
        name: menuItems.name,
        imageUrl: menuItems.imageUrl,
      })
      .from(foodOrderItems)
      .leftJoin(menuItems, eq(foodOrderItems.menuItemId, menuItems.id))
      .where(inArray(foodOrderItems.foodOrderId, ids));
    const partnerIds = [...new Set(orders.map((o) => o.deliveryPartnerId).filter((id): id is string => !!id))];
    const partnerMap = new Map<string, any>();
    if (partnerIds.length > 0) {
      const partners = await this.db.select().from(deliveryPartners).where(inArray(deliveryPartners.id, partnerIds));
      const userIds = partners.map((p) => p.userId);
      const partnerUsers = userIds.length ? await this.db.select().from(users).where(inArray(users.id, userIds)) : [];
      const userMap = new Map(partnerUsers.map((u) => [u.id, u]));
      for (const p of partners) {
        const u = userMap.get(p.userId);
        partnerMap.set(p.id, {
          id: p.id,
          name: u?.name || 'Delivery Partner',
          phone: u?.phone || '',
          vehicleType: p.vehicleType || 'Bike',
        });
      }
    }
    return orders.map((o) => ({
      ...o,
      items: items.filter((i) => i.foodOrderId === o.id),
      deliveryPartner: o.deliveryPartnerId ? partnerMap.get(o.deliveryPartnerId) ?? null : null,
    }));
  }

  async handlePaymentSatisfied(type: 'grocery' | 'food', orderId: string, opts: { reopen?: boolean } = {}) {
    if (type === 'grocery') {
      const [order] = await this.db.select().from(groceryOrders).where(eq(groceryOrders.id, orderId)).limit(1);
      if (!order || !order.vendorId) return;

      // Idempotency check: don't create multiple attempts for the same order
      const [latestAttempt] = await this.db
        .select()
        .from(allocationAttempts)
        .where(eq(allocationAttempts.groceryOrderId, orderId))
        .orderBy(desc(allocationAttempts.attemptNo))
        .limit(1);

      // A reopened order starts a fresh attempt after the ones that failed it.
      if (!latestAttempt || opts.reopen) {
        await this.allocation.createAttempt(order.id, order.vendorId, (latestAttempt?.attemptNo ?? 0) + 1);
        const [vendorRow] = await this.db.select().from(vendors).where(eq(vendors.id, order.vendorId)).limit(1);
        if (vendorRow && vendorRow.userId !== order.customerId) {
          const items = await this.db.select().from(groceryOrderItems).where(eq(groceryOrderItems.groceryOrderId, order.id));
          this.notifications.notifyPush(
            vendorRow.userId,
            'order_placed',
            orderPlacedVendorPush(this.orderCode(order.id), items.length, order.id, 'grocery'),
          );
        }
      }

      // Notify all admins of newly placed/active order (so admins receive push alerts even when the admin app is closed)
      const [customerUser] = order.customerId
        ? await this.db.select().from(users).where(eq(users.id, order.customerId)).limit(1)
        : [null];
      this.notifications.notifyAllAdminsPush(
        'order_placed',
        orderPlacedAdminPush(this.orderCode(order.id), order.total, 'grocery', order.id, customerUser?.name ?? undefined),
      );
    } else {
      const [order] = await this.db.select().from(foodOrders).where(eq(foodOrders.id, orderId)).limit(1);
      if (!order || !order.restaurantId) return;

      const [restaurant] = await this.db.select().from(restaurants).where(eq(restaurants.id, order.restaurantId)).limit(1);
      if (restaurant && restaurant.vendorId) {
        const [vendorRow] = await this.db.select().from(vendors).where(eq(vendors.id, restaurant.vendorId)).limit(1);
        if (vendorRow && vendorRow.userId !== order.customerId) {
          const items = await this.db.select().from(foodOrderItems).where(eq(foodOrderItems.foodOrderId, order.id));
          this.notifications.notifyPush(
            vendorRow.userId,
            'order_placed',
            orderPlacedVendorPush(this.orderCode(order.id), items.length, order.id, 'food'),
          );
        }
      }

      // Notify all admins of newly placed/active order (so admins receive push alerts even when the admin app is closed)
      const [customerUser] = order.customerId
        ? await this.db.select().from(users).where(eq(users.id, order.customerId)).limit(1)
        : [null];
      this.notifications.notifyAllAdminsPush(
        'order_placed',
        orderPlacedAdminPush(this.orderCode(order.id), order.total, 'food', order.id, customerUser?.name ?? undefined),
      );
    }
  }

  async listVendorIncomingGroceryOrders(userId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const rows = await this.db
      .select({ attempt: allocationAttempts, order: groceryOrders })
      .from(allocationAttempts)
      .innerJoin(groceryOrders, eq(allocationAttempts.groceryOrderId, groceryOrders.id))
      .where(
        and(
          eq(allocationAttempts.vendorId, vendor.id),
          eq(allocationAttempts.outcome, 'pending'),
          inArray(groceryOrders.paymentStatus, ['paid', 'pending_cod', 'collected']),
        ),
      );
    const orders = rows.map((r) => ({ ...r.order, slaDeadline: r.attempt.slaDeadline, attemptId: r.attempt.id }));
    return this.attachGroceryItems(orders);
  }

  // Terminal orders (Phase 5 finally makes 'delivered' reachable) — the
  // vendor app's Order History screen has been filtering for these statuses
  // since Phase 4 but had no endpoint to source them from; "active" only
  // ever covers what the vendor still has to act on.
  async listVendorHistoryGroceryOrders(userId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const orders = await this.db
      .select()
      .from(groceryOrders)
      .where(and(eq(groceryOrders.vendorId, vendor.id), inArray(groceryOrders.paymentStatus, CONFIRMED_PAYMENT_STATUSES)))
      .orderBy(desc(groceryOrders.createdAt))
      .limit(100);
    return this.attachGroceryItems(orders);
  }

  async listVendorHistoryFoodOrders(userId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const restaurant = await this.catalog.getOrCreateRestaurant(vendor.id);
    const orders = await this.db
      .select()
      .from(foodOrders)
      .where(and(eq(foodOrders.restaurantId, restaurant.id), inArray(foodOrders.paymentStatus, CONFIRMED_PAYMENT_STATUSES)))
      .orderBy(desc(foodOrders.createdAt))
      .limit(100);
    return this.attachFoodItems(orders);
  }

  async listVendorActiveGroceryOrders(userId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const orders = await this.db
      .select()
      .from(groceryOrders)
      .where(
        and(
          eq(groceryOrders.vendorId, vendor.id),
          inArray(groceryOrders.paymentStatus, ['paid', 'pending_cod', 'collected']),
          or(
            eq(groceryOrders.status, 'vendor_accepted'),
            eq(groceryOrders.status, 'preparing'),
            eq(groceryOrders.status, 'ready'),
            eq(groceryOrders.status, 'handed_over'),
          ),
        ),
      )
      .orderBy(desc(groceryOrders.createdAt));
    return this.attachGroceryItems(orders);
  }

  async acceptGroceryOrder(userId: string, orderId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const attempt = await this.requirePendingAttempt(orderId, vendor.id);
    await this.requirePaymentSatisfied('grocery', orderId);

    await this.allocation.handleAcceptance(attempt.id);
    const [updated] = await this.db
      .update(groceryOrders)
      .set({ status: 'vendor_accepted' })
      .where(eq(groceryOrders.id, orderId))
      .returning();
    await this.db.insert(orderStatusHistory).values({
      groceryOrderId: orderId,
      status: 'vendor_accepted',
      actorRole: 'vendor',
      changedBy: userId,
    });
    this.notifications.notifyPush(
      updated.customerId,
      'order_confirmed',
      orderConfirmedCustomerPush(this.orderCode(orderId), orderId, 'grocery'),
    );
    return this.getGroceryOrder(orderId, { userId, role: 'vendor' });
  }

  async rejectGroceryOrder(userId: string, orderId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const attempt = await this.requirePendingAttempt(orderId, vendor.id);
    // Silent reallocation — no order_status_history entry (customer never
    // sees a rejection happen, per PRD Section 7.2).
    await this.allocation.handleRejection(attempt.id);
    return { ok: true };
  }

  private async requirePendingAttempt(groceryOrderId: string, vendorId: string) {
    const [attempt] = await this.db
      .select()
      .from(allocationAttempts)
      .where(
        and(
          eq(allocationAttempts.groceryOrderId, groceryOrderId),
          eq(allocationAttempts.vendorId, vendorId),
          eq(allocationAttempts.outcome, 'pending'),
        ),
      )
      .limit(1);
    if (!attempt) throw new NotFoundException('No pending allocation for this order and vendor');
    return attempt;
  }

  // Phase 6: an order can only reach vendor-accepted ("confirmed") once
  // payment is resolved one way or another — paid online, or COD (which is
  // always immediately fine, collected only at delivery). Reads the
  // denormalized paymentStatus column directly rather than round-tripping
  // through PaymentService, since OrderService already has the order row.
  private async requirePaymentSatisfied(type: 'grocery' | 'food', orderId: string) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order || !this.payments.isSatisfied(order.paymentStatus)) {
      throw new BadRequestException('Payment has not been confirmed for this order yet');
    }
  }

  async advanceGroceryOrder(userId: string, orderId: string, dto: AdvanceStatusDto) {
    const vendor = await this.catalog.requireVendor(userId);
    const order = await this.requireOwnGroceryOrder(orderId, vendor.id);
    this.assertForwardTransition(order.status, dto.status);

    await this.db.update(groceryOrders).set({ status: dto.status }).where(eq(groceryOrders.id, orderId));
    await this.db.insert(orderStatusHistory).values({
      groceryOrderId: orderId,
      status: dto.status,
      actorRole: 'vendor',
      changedBy: userId,
    });

    // Auto-match delivery partner as soon as order is preparing, ready, or handed over
    if (dto.status === 'ready' || dto.status === 'handed_over' || dto.status === 'preparing') {
      await this.delivery.triggerAssignment('grocery', orderId);
    }

    return this.getGroceryOrder(orderId, { userId, role: 'vendor' });
  }

  async correctGroceryOrderStatus(userId: string, orderId: string, dto: CorrectStatusDto) {
    const vendor = await this.catalog.requireVendor(userId);
    const order = await this.requireOwnGroceryOrder(orderId, vendor.id);
    this.assertCorrection(order.status, dto.status);

    await this.db.update(groceryOrders).set({ status: dto.status }).where(eq(groceryOrders.id, orderId));
    await this.db.insert(orderStatusHistory).values({
      groceryOrderId: orderId,
      status: dto.status,
      actorRole: 'vendor',
      changedBy: userId,
    });
    return this.getGroceryOrder(orderId, { userId, role: 'vendor' });
  }

  private async requireOwnGroceryOrder(orderId: string, vendorId: string) {
    const [order] = await this.db.select().from(groceryOrders).where(eq(groceryOrders.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (order.vendorId !== vendorId) throw new ForbiddenException('Not your order');
    return order;
  }

  // ---------- Vendor: food ----------

  async listVendorIncomingFoodOrders(userId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const restaurant = await this.catalog.getOrCreateRestaurant(vendor.id);
    const orders = await this.db
      .select()
      .from(foodOrders)
      .where(
        and(
          eq(foodOrders.restaurantId, restaurant.id),
          eq(foodOrders.status, 'placed'),
          inArray(foodOrders.paymentStatus, ['paid', 'pending_cod', 'collected']),
        ),
      )
      .orderBy(desc(foodOrders.createdAt));
    return this.attachFoodItems(orders);
  }

  async listVendorActiveFoodOrders(userId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const restaurant = await this.catalog.getOrCreateRestaurant(vendor.id);
    const orders = await this.db
      .select()
      .from(foodOrders)
      .where(
        and(
          eq(foodOrders.restaurantId, restaurant.id),
          inArray(foodOrders.paymentStatus, ['paid', 'pending_cod', 'collected']),
          or(
            eq(foodOrders.status, 'vendor_accepted'),
            eq(foodOrders.status, 'preparing'),
            eq(foodOrders.status, 'ready'),
            eq(foodOrders.status, 'handed_over'),
          ),
        ),
      )
      .orderBy(desc(foodOrders.createdAt));
    return this.attachFoodItems(orders);
  }

  private async requireOwnFoodOrder(orderId: string, vendorId: string) {
    const [order] = await this.db.select().from(foodOrders).where(eq(foodOrders.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    const [restaurant] = await this.db.select().from(restaurants).where(eq(restaurants.id, order.restaurantId)).limit(1);
    if (!restaurant || restaurant.vendorId !== vendorId) throw new ForbiddenException('Not your order');
    return order;
  }

  async acceptFoodOrder(userId: string, orderId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const order = await this.requireOwnFoodOrder(orderId, vendor.id);
    if (order.status !== 'placed') throw new BadRequestException('Order already responded to');
    await this.requirePaymentSatisfied('food', orderId);

    await this.db.update(foodOrders).set({ status: 'vendor_accepted' }).where(eq(foodOrders.id, orderId));
    await this.db.insert(orderStatusHistory).values({
      foodOrderId: orderId,
      status: 'vendor_accepted',
      actorRole: 'vendor',
      changedBy: userId,
    });
    this.notifications.notifyPush(
      order.customerId,
      'order_confirmed',
      orderConfirmedCustomerPush(this.orderCode(orderId), orderId, 'food'),
    );
    return this.getFoodOrder(orderId, { userId, role: 'vendor' });
  }

  async rejectFoodOrder(userId: string, orderId: string) {
    const vendor = await this.catalog.requireVendor(userId);
    const order = await this.requireOwnFoodOrder(orderId, vendor.id);
    if (order.status !== 'placed') throw new BadRequestException('Order already responded to');

    // No reallocation concept for food (single restaurant chosen explicitly
    // by the customer) — a reject fails the order outright.
    await this.db.update(foodOrders).set({ status: 'failed' }).where(eq(foodOrders.id, orderId));
    await this.db.insert(orderStatusHistory).values({
      foodOrderId: orderId,
      status: 'failed',
      actorRole: 'vendor',
      changedBy: userId,
    });
    // A vendor can reject before or after the customer already paid via
    // UPI (the payment gate only blocks *accept*, not the reject path) —
    // a no-op if payment never got past `pending`, or for COD.
    await this.payments.markRefundPendingIfPaid('food', orderId);
    // Matrix's "Order cancelled" row — mapped onto this real 'failed'
    // transition since no dedicated cancel endpoint exists (flagged in
    // CLAUDE.md). No delivery partner is ever assigned pre-accept, so
    // there's no partner-alert cell to fire here. The vendor cell fires
    // even though the vendor caused it themselves (rejecting is the only
    // real 'cancelled' trigger this row can attach to) — harmless, just a
    // same-action confirmation rather than a true third-party alert.
    this.notifications.notifyPush(
      order.customerId,
      'order_cancelled',
      orderCancelledCustomerPush(this.orderCode(orderId), orderId, 'food'),
    );
    this.notifications.notifyPush(userId, 'order_cancelled', orderCancelledVendorPush(this.orderCode(orderId), orderId));
    this.notifications.notifyAllAdminsPush(
      'order_cancelled',
      orderCancelledAdminPush(this.orderCode(orderId), orderId, 'food', 'vendor'),
    );
    return this.getFoodOrder(orderId, { userId, role: 'vendor' });
  }

  async advanceFoodOrder(userId: string, orderId: string, dto: AdvanceStatusDto) {
    const vendor = await this.catalog.requireVendor(userId);
    const order = await this.requireOwnFoodOrder(orderId, vendor.id);
    this.assertForwardTransition(order.status, dto.status);

    await this.db.update(foodOrders).set({ status: dto.status }).where(eq(foodOrders.id, orderId));
    await this.db.insert(orderStatusHistory).values({
      foodOrderId: orderId,
      status: dto.status,
      actorRole: 'vendor',
      changedBy: userId,
    });

    // Auto-match delivery partner as soon as order is preparing, ready, or handed over
    if (dto.status === 'ready' || dto.status === 'handed_over' || dto.status === 'preparing') {
      await this.delivery.triggerAssignment('food', orderId);
    }

    return this.getFoodOrder(orderId, { userId, role: 'vendor' });
  }

  async correctFoodOrderStatus(userId: string, orderId: string, dto: CorrectStatusDto) {
    const vendor = await this.catalog.requireVendor(userId);
    const order = await this.requireOwnFoodOrder(orderId, vendor.id);
    this.assertCorrection(order.status, dto.status);

    await this.db.update(foodOrders).set({ status: dto.status }).where(eq(foodOrders.id, orderId));
    await this.db.insert(orderStatusHistory).values({
      foodOrderId: orderId,
      status: dto.status,
      actorRole: 'vendor',
      changedBy: userId,
    });
    return this.getFoodOrder(orderId, { userId, role: 'vendor' });
  }

  // ---------- Shared status-transition rules ----------

  private assertForwardTransition(currentStatus: string, requested: string) {
    const currentIndex = STATUS_SEQUENCE.indexOf(currentStatus as (typeof STATUS_SEQUENCE)[number]);
    const requestedIndex = STATUS_SEQUENCE.indexOf(requested as (typeof STATUS_SEQUENCE)[number]);
    if (currentIndex === -1 || requestedIndex !== currentIndex + 1) {
      throw new BadRequestException(
        `Cannot move from "${currentStatus}" to "${requested}" — status must advance one step at a time`,
      );
    }
  }

  private assertCorrection(currentStatus: string, requested: string) {
    const currentIndex = STATUS_SEQUENCE.indexOf(currentStatus as (typeof STATUS_SEQUENCE)[number]);
    const requestedIndex = STATUS_SEQUENCE.indexOf(requested as (typeof STATUS_SEQUENCE)[number]);
    if (currentIndex === -1 || requestedIndex !== currentIndex - 1) {
      throw new BadRequestException(`"${requested}" is not the step immediately before "${currentStatus}"`);
    }
  }

  // ---------- Admin: unified view ----------

  // Orders whose checkout was never completed (online payment still pending/failed)
  // are hidden by default — they are abandoned carts, not real orders. Admin can still
  // see them on the Payments page, or here with includeUnpaid.
  async listAllOrdersForAdmin(opts: { includeUnpaid?: boolean; page?: number; limit?: number } = {}) {
    const grocery = await this.db
      .select()
      .from(groceryOrders)
      .where(
        opts.includeUnpaid
          ? undefined
          : inArray(groceryOrders.paymentStatus, CONFIRMED_PAYMENT_STATUSES),
      )
      .orderBy(desc(groceryOrders.createdAt));
    const food = await this.db
      .select()
      .from(foodOrders)
      .where(
        opts.includeUnpaid
          ? undefined
          : inArray(foodOrders.paymentStatus, CONFIRMED_PAYMENT_STATUSES),
      )
      .orderBy(desc(foodOrders.createdAt));

    const customerIds = [...new Set([...grocery.map((o) => o.customerId), ...food.map((o) => o.customerId)])];
    const customerRows = customerIds.length
      ? await this.db.select().from(users).where(inArray(users.id, customerIds))
      : [];
    const customerMap = new Map(
      customerRows.map((u) => [
        u.id,
        {
          name: u.name?.trim() || null,
          phone: u.phone?.trim() || '',
        },
      ]),
    );

    const groceryVendorIds = [...new Set(grocery.map((o) => o.vendorId).filter((id): id is string => Boolean(id)))];
    const vendorRows = groceryVendorIds.length
      ? await this.db
          .select({ id: vendors.id, name: vendors.businessName, phone: users.phone })
          .from(vendors)
          .leftJoin(users, eq(vendors.userId, users.id))
          .where(inArray(vendors.id, groceryVendorIds))
      : [];
    const vendorMap = new Map(vendorRows.map((v) => [v.id, { name: v.name, phone: v.phone || '' }]));

    const foodRestaurantIds = [...new Set(food.map((o) => o.restaurantId).filter((id): id is string => Boolean(id)))];
    const restaurantRows = foodRestaurantIds.length
      ? await this.db
          .select({ id: restaurants.id, name: restaurants.name, phone: users.phone })
          .from(restaurants)
          .leftJoin(vendors, eq(restaurants.vendorId, vendors.id))
          .leftJoin(users, eq(vendors.userId, users.id))
          .where(inArray(restaurants.id, foodRestaurantIds))
      : [];
    const restaurantMap = new Map(restaurantRows.map((r) => [r.id, { name: r.name, phone: r.phone || '' }]));

    // deliveryOtp is stripped here the same way withOtpVisibility strips it
    // for the single-order admin timeline view — the list endpoint spreads
    // the raw row and would otherwise leak every order's doorstep code to
    // any admin request.
    const attachedGrocery = await this.attachGroceryItems(grocery);
    const attachedFood = await this.attachFoodItems(food);

    const mappedGrocery = attachedGrocery.map((o) => {
      const { deliveryOtp: _otp, ...rest } = o;
      const cust = customerMap.get(o.customerId);
      const vend = vendorMap.get(o.vendorId);
      let walletAmount = Number(o.walletAmount || 0);
      const total = Number(o.total || 0);
      const remaining = Math.max(0, Math.round((total - walletAmount) * 100) / 100);
      const isCod = o.paymentMethod === 'cod' || o.paymentStatus === 'pending_cod' || o.paymentStatus === 'collected';
      const isWalletOnly = o.paymentMethod === 'wallet' || (walletAmount >= total && total > 0);
      if (isWalletOnly) walletAmount = total;
      const codAmount = isWalletOnly ? 0 : isCod ? remaining : 0;
      const upiAmount = isWalletOnly || isCod ? 0 : remaining;
      const isSplitPayment = walletAmount > 0 && (upiAmount > 0 || codAmount > 0);
      const paymentBreakdown = {
        total,
        walletAmount,
        upiAmount,
        codAmount,
        paymentMethod: o.paymentMethod || (codAmount > 0 ? 'cod' : upiAmount > 0 ? 'upi' : walletAmount > 0 ? 'wallet' : 'unknown'),
        paymentStatus: o.paymentStatus,
        isSplitPayment,
      };
      return {
        ...rest,
        type: 'grocery' as const,
        customerName: cust?.name || cust?.phone || 'Customer',
        customerPhone: cust?.phone || '',
        vendorName: vend?.name || '',
        vendorPhone: vend?.phone || '',
        paymentProvider: o.paymentMethod || undefined,
        placedAt: o.createdAt,
        walletAmount,
        codAmount,
        upiAmount,
        isSplitPayment,
        paymentBreakdown,
      };
    });

    const mappedFood = attachedFood.map((o) => {
      const { deliveryOtp: _otp, ...rest } = o;
      const cust = customerMap.get(o.customerId);
      const restSummary = restaurantMap.get(o.restaurantId);
      let walletAmount = Number(o.walletAmount || 0);
      const total = Number(o.total || 0);
      const remaining = Math.max(0, Math.round((total - walletAmount) * 100) / 100);
      const isCod = o.paymentMethod === 'cod' || o.paymentStatus === 'pending_cod' || o.paymentStatus === 'collected';
      const isWalletOnly = o.paymentMethod === 'wallet' || (walletAmount >= total && total > 0);
      if (isWalletOnly) walletAmount = total;
      const codAmount = isWalletOnly ? 0 : isCod ? remaining : 0;
      const upiAmount = isWalletOnly || isCod ? 0 : remaining;
      const isSplitPayment = walletAmount > 0 && (upiAmount > 0 || codAmount > 0);
      const paymentBreakdown = {
        total,
        walletAmount,
        upiAmount,
        codAmount,
        paymentMethod: o.paymentMethod || (codAmount > 0 ? 'cod' : upiAmount > 0 ? 'upi' : walletAmount > 0 ? 'wallet' : 'unknown'),
        paymentStatus: o.paymentStatus,
        isSplitPayment,
      };
      return {
        ...rest,
        type: 'food' as const,
        customerName: cust?.name || cust?.phone || 'Customer',
        customerPhone: cust?.phone || '',
        vendorName: restSummary?.name || '',
        vendorPhone: restSummary?.phone || '',
        paymentProvider: o.paymentMethod || undefined,
        placedAt: o.createdAt,
        walletAmount,
        codAmount,
        upiAmount,
        isSplitPayment,
        paymentBreakdown,
      };
    });

    const total = mappedGrocery.length + mappedFood.length;
    let paginatedGrocery = mappedGrocery;
    let paginatedFood = mappedFood;

    if (opts.page && opts.limit) {
      const offset = (opts.page - 1) * opts.limit;
      // Combine sorted by createdAt, slice, then partition back
      const combined = [...mappedGrocery, ...mappedFood].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      const sliced = combined.slice(offset, offset + opts.limit);
      paginatedGrocery = sliced.filter((o) => o.type === 'grocery');
      paginatedFood = sliced.filter((o) => o.type === 'food');
    }

    return {
      grocery: paginatedGrocery,
      food: paginatedFood,
      pagination: {
        page: opts.page || 1,
        limit: opts.limit || total,
        total,
        totalPages: opts.limit ? Math.ceil(total / opts.limit) : 1,
      },
    };
  }

  async getOrderTimelineForAdmin(type: 'grocery' | 'food', id: string) {
    return type === 'grocery'
      ? this.getGroceryOrder(id, { userId: '', role: 'admin' })
      : this.getFoodOrder(id, { userId: '', role: 'admin' });
  }

  // Real "cancel order" (Phase 4 originally called for this, never built —
  // closed as housekeeping before Phase 8). Admin-triggered only; customer
  // self-service cancel isn't wired up here (flagged, not silently
  // skipped — would need its own eligibility rules, e.g. "only before
  // vendor_accepted", that nothing today defines). Any non-terminal order
  // can be cancelled; a delivery partner formally accepting an order is
  // the practical point past which cancelling stops making sense, but
  // there's no explicit business rule requiring that cutoff either, so
  // it's left to the admin's judgement rather than enforced here.
  async cancelOrder(adminUserId: string, type: 'grocery' | 'food', orderId: string) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (['delivered', 'failed', 'cancelled'].includes(order.status)) {
      throw new BadRequestException(`Order is already "${order.status}" — nothing to cancel`);
    }

    const [updated] = await this.db.update(table).set({ status: 'cancelled' }).where(eq(table.id, orderId)).returning();
    await this.db.insert(orderStatusHistory).values({
      ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
      status: 'cancelled',
      actorRole: 'admin',
      changedBy: adminUserId,
    });

    // Same refund-pending hook Phase 6's housekeeping wired into every
    // other real 'failed' transition — a cancelled order that was already
    // paid via UPI owes the customer a refund exactly the same way.
    await this.payments.markRefundPendingIfPaid(type, orderId);

    // Cancel any pending affiliate commission for this order
    await this.wallet.cancelPendingCommission(type, orderId);

    const orderCode = this.orderCode(orderId);
    this.notifications.notifyPush(updated.customerId, 'order_cancelled', orderCancelledCustomerPush(orderCode, orderId, type));
    // Vendor/partner never heard about an order whose payment was never completed, so no cancel notice either.
    const vendorKnewOrder = CONFIRMED_PAYMENT_STATUSES.includes(updated.paymentStatus);
    const vendorUserId = vendorKnewOrder ? await this.vendorUserIdForOrder(type, updated) : null;
    if (vendorUserId) this.notifications.notifyPush(vendorUserId, 'order_cancelled', orderCancelledVendorPush(orderCode, orderId));
    if (updated.deliveryPartnerId) {
      const [partner] = await this.db.select().from(deliveryPartners).where(eq(deliveryPartners.id, updated.deliveryPartnerId)).limit(1);
      if (partner) this.notifications.notifyPush(partner.userId, 'order_cancelled', orderCancelledPartnerPush(orderCode, orderId));
    }
    this.notifications.notifyAllAdminsPush(
      'order_cancelled',
      orderCancelledAdminPush(orderCode, orderId, type, 'admin'),
    );

    return type === 'grocery'
      ? this.getGroceryOrder(orderId, { userId: adminUserId, role: 'admin' })
      : this.getFoodOrder(orderId, { userId: adminUserId, role: 'admin' });
  }

  // Admin puts an order into any stage from vendor_accepted to delivered by
  // hand (vendor or partner not responding, phone/app trouble). Every change
  // is written to the timeline as admin. A cancelled/failed order has to be
  // restored first.
  async setOrderStatusByAdmin(
    adminUserId: string,
    type: 'grocery' | 'food',
    orderId: string,
    status: (typeof ADMIN_SETTABLE_STATUSES)[number],
  ) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (['cancelled', 'failed'].includes(order.status)) {
      throw new BadRequestException(`Restore this ${order.status} order first, then set its status`);
    }
    if (order.status === 'delivered') throw new BadRequestException('Order is already delivered');
    if (order.status === status) throw new BadRequestException(`Order is already "${status}"`);
    const needsPartner = ['delivery_assigned', 'picked_up', 'out_for_delivery', 'delivered'].includes(status);
    if (needsPartner && !order.deliveryPartnerId) {
      throw new BadRequestException('Assign a delivery partner before setting this status');
    }

    const timeline = () =>
      type === 'grocery'
        ? this.getGroceryOrder(orderId, { userId: adminUserId, role: 'admin' })
        : this.getFoodOrder(orderId, { userId: adminUserId, role: 'admin' });

    // A placed order still needs its vendor acceptance (and payment check) first.
    if (order.status === 'placed') {
      await this.acceptOrderByAdmin(adminUserId, type, orderId);
      if (status === 'vendor_accepted') return timeline();
    }

    if (status === 'delivered') {
      await this.delivery.adminCompleteDelivery(adminUserId, type, orderId);
      return timeline();
    }

    const [updated] = await this.db.update(table).set({ status }).where(eq(table.id, orderId)).returning();
    await this.db.insert(orderStatusHistory).values({
      ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
      status,
      actorRole: 'admin',
      changedBy: adminUserId,
    });

    const orderCode = this.orderCode(orderId);
    if (status === 'picked_up') {
      this.notifications.notifyPush(updated.customerId, 'picked_up', pickedUpCustomerPush(orderCode, orderId, type));
      const vendorUserId = await this.vendorUserIdForOrder(type, updated);
      if (vendorUserId) this.notifications.notifyPush(vendorUserId, 'picked_up', pickedUpVendorPush(orderCode, orderId));
    } else if (status === 'out_for_delivery') {
      this.notifications.notifyPush(
        updated.customerId,
        'out_for_delivery',
        outForDeliveryCustomerPush(orderCode, orderId, type, updated.deliveryOtp),
      );
    } else if (['preparing', 'ready', 'handed_over'].includes(status) && !updated.deliveryPartnerId) {
      // Same auto-match the vendor's own status change starts.
      await this.delivery.triggerAssignment(type, orderId);
    }

    return timeline();
  }

  async assignPartnerByAdmin(adminUserId: string, type: 'grocery' | 'food', orderId: string, partnerId: string) {
    await this.delivery.adminAssignPartner(adminUserId, type, orderId, partnerId);
    return type === 'grocery'
      ? this.getGroceryOrder(orderId, { userId: adminUserId, role: 'admin' })
      : this.getFoodOrder(orderId, { userId: adminUserId, role: 'admin' });
  }

  async acceptOrderByAdmin(adminUserId: string, type: 'grocery' | 'food', orderId: string) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (['cancelled', 'failed', 'delivered'].includes(order.status)) {
      throw new BadRequestException(`Cannot accept order in "${order.status}" status`);
    }
    if (order.status !== 'placed') {
      throw new BadRequestException(`Order has already been accepted (current status: "${order.status}")`);
    }
    await this.requirePaymentSatisfied(type, orderId);

    if (type === 'grocery') {
      const [attempt] = await this.db
        .select()
        .from(allocationAttempts)
        .where(and(eq(allocationAttempts.groceryOrderId, orderId), eq(allocationAttempts.outcome, 'pending')))
        .limit(1);
      if (attempt) {
        await this.allocation.handleAcceptance(attempt.id);
      }
    }

    const [updated] = await this.db
      .update(table)
      .set({ status: 'vendor_accepted' })
      .where(eq(table.id, orderId))
      .returning();

    await this.db.insert(orderStatusHistory).values({
      ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
      status: 'vendor_accepted',
      actorRole: 'admin',
      changedBy: adminUserId,
    });

    const orderCode = this.orderCode(orderId);
    this.notifications.notifyPush(
      updated.customerId,
      'order_confirmed',
      orderConfirmedCustomerPush(orderCode, orderId, type),
    );

    const vendorUserId = await this.vendorUserIdForOrder(type, updated);
    if (vendorUserId) {
      this.notifications.notifyPush(
        vendorUserId,
        'order_confirmed',
        {
          title: 'Order accepted by Admin',
          body: `Order ${orderCode} has been accepted by Admin on your behalf. Please prepare the items.`,
          data: { event: 'order_confirmed', orderId, type, link: `/orders/${orderId}` },
        },
      );
    }

    return type === 'grocery'
      ? this.getGroceryOrder(orderId, { userId: adminUserId, role: 'admin' })
      : this.getFoodOrder(orderId, { userId: adminUserId, role: 'admin' });
  }

  // Admin places an order for a customer who can't do it themselves (phone
  // support, no app access). Priced exactly like the customer's own checkout;
  // the timeline shows the admin as the actor. Payment is settled right away
  // so the vendor hears about it: 'cod' = cash on delivery, 'paid' = payment
  // already received and confirmed by the admin.
  async createOrderForCustomer(
    adminUserId: string,
    type: 'grocery' | 'food',
    customerId: string,
    dto: CreateGroceryOrderDto | CreateFoodOrderDto,
    paymentMethod: 'cod' | 'paid',
  ) {
    const [customer] = await this.db.select().from(users).where(eq(users.id, customerId)).limit(1);
    if (!customer || customer.role !== 'customer') throw new NotFoundException('Customer not found');

    const actor = { userId: adminUserId, role: 'admin' as const };
    const created =
      type === 'grocery'
        ? await this.createGroceryOrder(customerId, dto as CreateGroceryOrderDto, actor)
        : await this.createFoodOrder(customerId, dto as CreateFoodOrderDto, actor);

    // An idempotent replay returns the existing order — don't initiate payment twice.
    if (!created.paymentStatus || created.paymentStatus === 'pending') {
      await this.payments.initiate(type, created.id, customerId, paymentMethod === 'cod' ? 'cod' : 'online');
      if (paymentMethod === 'paid') await this.payments.confirmByCustomer(type, created.id, customerId);
    }

    return type === 'grocery'
      ? this.getGroceryOrder(created.id, { userId: adminUserId, role: 'admin' })
      : this.getFoodOrder(created.id, { userId: adminUserId, role: 'admin' });
  }

  async restoreOrder(adminUserId: string, type: 'grocery' | 'food', orderId: string) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (!['cancelled', 'failed'].includes(order.status)) {
      throw new BadRequestException(`Only cancelled or failed orders can be restored (current status: "${order.status}")`);
    }

    // If refund was pending, restore payment state
    await this.payments.restorePaymentStatusIfRestored(type, orderId);

    // Reinstate affiliate commission if applicable
    await this.wallet.restorePendingCommission(type, orderId);

    let revertedPaymentStatus = order.paymentStatus;
    if (revertedPaymentStatus === 'refund_pending') {
      revertedPaymentStatus = 'paid';
    }

    const [updated] = await this.db
      .update(table)
      .set({ status: 'placed', paymentStatus: revertedPaymentStatus })
      .where(eq(table.id, orderId))
      .returning();

    // If grocery order, re-create an allocation attempt for the assigned vendor if one exists
    if (type === 'grocery') {
      const groceryOrder = order as typeof groceryOrders.$inferSelect;
      if (groceryOrder.vendorId) {
        const [existingPending] = await this.db
          .select()
          .from(allocationAttempts)
          .where(and(eq(allocationAttempts.groceryOrderId, orderId), eq(allocationAttempts.outcome, 'pending')))
          .limit(1);
        if (!existingPending) {
          await this.allocation.createAttempt(orderId, groceryOrder.vendorId, 1);
        }
      }
    }

    await this.db.insert(orderStatusHistory).values({
      ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
      status: 'placed',
      actorRole: 'admin',
      changedBy: adminUserId,
    });

    const orderCode = this.orderCode(orderId);
    this.notifications.notifyPush(
      updated.customerId,
      'order_restored',
      {
        title: 'Order Restored',
        body: `Your order ${orderCode} has been restored by support and is now active.`,
        data: { event: 'order_restored', orderId, type, link: `/order/${orderId}?type=${type}` },
      },
    );

    const vendorUserId = await this.vendorUserIdForOrder(type, updated);
    if (vendorUserId) {
      this.notifications.notifyPush(
        vendorUserId,
        'order_placed',
        orderPlacedVendorPush(orderCode, 1, orderId, type),
      );
    }

    return type === 'grocery'
      ? this.getGroceryOrder(orderId, { userId: adminUserId, role: 'admin' })
      : this.getFoodOrder(orderId, { userId: adminUserId, role: 'admin' });
  }
  async changeOrderVendor(adminUserId: string, type: 'grocery' | 'food', orderId: string, dto: ChangeOrderVendorDto) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');

    if (order.status === 'delivered') {
      throw new BadRequestException('Cannot change vendor for a completed/delivered order');
    }
    if (order.status === 'picked_up' || order.status === 'out_for_delivery') {
      throw new BadRequestException(`Cannot change vendor once order is in physical delivery transit (${order.status})`);
    }
    if (order.status === 'cancelled' || order.status === 'failed') {
      throw new BadRequestException(`Cannot change vendor for "${order.status}" order — please restore the order first`);
    }

    const orderCode = this.orderCode(orderId);

    // If a delivery partner was assigned prior to reassignment, cancel assignment & detach partner
    if (order.deliveryPartnerId) {
      const [partner] = await this.db
        .select()
        .from(deliveryPartners)
        .where(eq(deliveryPartners.id, order.deliveryPartnerId))
        .limit(1);
      if (partner) {
        this.notifications.notifyPush(
          partner.userId,
          'order_cancelled',
          {
            title: 'Order Reassigned',
            body: `Order ${orderCode} was reassigned to another store by Admin. Pickup cancelled.`,
            data: { event: 'assignment_cancelled', orderId, type },
          },
        );
      }
      await this.db
        .update(deliveryAssignments)
        .set({ outcome: 'timeout' })
        .where(
          and(
            type === 'grocery'
              ? eq(deliveryAssignments.groceryOrderId, orderId)
              : eq(deliveryAssignments.foodOrderId, orderId),
            inArray(deliveryAssignments.outcome, ['pending', 'accepted']),
          ),
        );
    }

    if (type === 'grocery') {
      const targetVendorId = dto.vendorId;
      if (!targetVendorId) {
        throw new BadRequestException('vendorId is required for grocery orders');
      }
      const [newVendor] = await this.db.select().from(vendors).where(eq(vendors.id, targetVendorId)).limit(1);
      if (!newVendor) throw new NotFoundException('Target vendor not found');

      const groceryOrder = order as typeof groceryOrders.$inferSelect;
      if (groceryOrder.vendorId === targetVendorId) {
        throw new BadRequestException('Order is already assigned to this vendor');
      }

      const oldVendorId = groceryOrder.vendorId;
      let oldVendorUserId: string | null = null;
      if (oldVendorId) {
        const [oldVendor] = await this.db.select().from(vendors).where(eq(vendors.id, oldVendorId)).limit(1);
        oldVendorUserId = oldVendor?.userId ?? null;
      }

      // If there is any pending allocation attempt for the old vendor, cancel it
      const [pendingAttempt] = await this.db
        .select()
        .from(allocationAttempts)
        .where(and(eq(allocationAttempts.groceryOrderId, orderId), eq(allocationAttempts.outcome, 'pending')))
        .limit(1);
      if (pendingAttempt) {
        await this.allocation.handleRejection(pendingAttempt.id);
      }

      // Update the vendor on the grocery order, reset status to placed and clear deliveryPartnerId
      const [updated] = await this.db
        .update(groceryOrders)
        .set({ vendorId: targetVendorId, status: 'placed', deliveryPartnerId: null })
        .where(eq(groceryOrders.id, orderId))
        .returning();

      // Create new allocation attempt for the new vendor
      await this.allocation.createAttempt(orderId, targetVendorId, 1);

      await this.db.insert(orderStatusHistory).values({
        groceryOrderId: orderId,
        status: 'placed',
        actorRole: 'admin',
        changedBy: adminUserId,
      });

      // Notify customer
      this.notifications.notifyPush(
        updated.customerId,
        'order_placed',
        {
          title: 'Store Updated',
          body: `Your order ${orderCode} has been reassigned to ${newVendor.businessName}.`,
          data: { event: 'order_updated', orderId, type: 'grocery', link: `/order/${orderId}?type=grocery` },
        },
      );

      // Notify old vendor
      if (oldVendorUserId) {
        this.notifications.notifyPush(
          oldVendorUserId,
          'order_cancelled',
          {
            title: 'Order Reassigned',
            body: `Order ${orderCode} has been reassigned to another store by Admin.`,
            data: { event: 'order_reassigned', orderId, type: 'grocery' },
          },
        );
      }

      // Notify new vendor
      if (newVendor.userId) {
        this.notifications.notifyPush(
          newVendor.userId,
          'order_placed',
          orderPlacedVendorPush(orderCode, 1, orderId, 'grocery'),
        );
      }

      return this.getGroceryOrder(orderId, { userId: adminUserId, role: 'admin' });
    } else {
      let targetRestaurantId = dto.restaurantId;
      if (!targetRestaurantId && dto.vendorId) {
        const [foundRest] = await this.db
          .select()
          .from(restaurants)
          .where(eq(restaurants.vendorId, dto.vendorId))
          .limit(1);
        if (foundRest) targetRestaurantId = foundRest.id;
      }

      if (!targetRestaurantId) {
        throw new BadRequestException('restaurantId or vendorId is required for food orders');
      }

      const [newRestaurant] = await this.db.select().from(restaurants).where(eq(restaurants.id, targetRestaurantId)).limit(1);
      if (!newRestaurant) throw new NotFoundException('Target restaurant not found');

      const foodOrder = order as typeof foodOrders.$inferSelect;
      if (foodOrder.restaurantId === targetRestaurantId) {
        throw new BadRequestException('Order is already assigned to this restaurant');
      }

      const oldRestaurantId = foodOrder.restaurantId;
      let oldRestaurantVendorUserId: string | null = null;
      if (oldRestaurantId) {
        const [oldRest] = await this.db.select().from(restaurants).where(eq(restaurants.id, oldRestaurantId)).limit(1);
        if (oldRest?.vendorId) {
          const [oldVend] = await this.db.select().from(vendors).where(eq(vendors.id, oldRest.vendorId)).limit(1);
          oldRestaurantVendorUserId = oldVend?.userId ?? null;
        }
      }

      const [updated] = await this.db
        .update(foodOrders)
        .set({ restaurantId: targetRestaurantId, status: 'placed', deliveryPartnerId: null })
        .where(eq(foodOrders.id, orderId))
        .returning();

      await this.db.insert(orderStatusHistory).values({
        foodOrderId: orderId,
        status: 'placed',
        actorRole: 'admin',
        changedBy: adminUserId,
      });

      // Notify customer
      this.notifications.notifyPush(
        updated.customerId,
        'order_placed',
        {
          title: 'Restaurant Updated',
          body: `Your order ${orderCode} has been reassigned to ${newRestaurant.name}.`,
          data: { event: 'order_updated', orderId, type: 'food', link: `/order/${orderId}?type=food` },
        },
      );

      // Notify old vendor
      if (oldRestaurantVendorUserId) {
        this.notifications.notifyPush(
          oldRestaurantVendorUserId,
          'order_cancelled',
          {
            title: 'Order Reassigned',
            body: `Order ${orderCode} has been reassigned to another restaurant by Admin.`,
            data: { event: 'order_reassigned', orderId, type: 'food' },
          },
        );
      }

      // Notify new vendor
      if (newRestaurant.vendorId) {
        const [newVend] = await this.db.select().from(vendors).where(eq(vendors.id, newRestaurant.vendorId)).limit(1);
        if (newVend?.userId) {
          this.notifications.notifyPush(
            newVend.userId,
            'order_placed',
            orderPlacedVendorPush(orderCode, 1, orderId, 'food'),
          );
        }
      }

      return this.getFoodOrder(orderId, { userId: adminUserId, role: 'admin' });
    }
  }

  async listCustomerAddressesForAdmin(customerId: string) {
    return this.db.select().from(addresses).where(eq(addresses.userId, customerId));
  }

  async cancelOrderForCustomer(customerId: string, type: 'grocery' | 'food', orderId: string) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId !== customerId) throw new ForbiddenException('You can only cancel your own orders');
    if (['delivered', 'failed', 'cancelled'].includes(order.status)) {
      throw new BadRequestException(`Order is already "${order.status}" — nothing to cancel`);
    }
    if (order.status !== 'placed') {
      throw new BadRequestException('Order can only be cancelled while waiting for store confirmation');
    }

    const [updated] = await this.db.update(table).set({ status: 'cancelled' }).where(eq(table.id, orderId)).returning();
    await this.db.insert(orderStatusHistory).values({
      ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
      status: 'cancelled',
      actorRole: 'customer',
      changedBy: customerId,
    });

    await this.payments.markRefundPendingIfPaid(type, orderId);

    // Cancel any pending affiliate commission for this order
    await this.wallet.cancelPendingCommission(type, orderId);

    const orderCode = this.orderCode(orderId);
    this.notifications.notifyPush(updated.customerId, 'order_cancelled', orderCancelledCustomerPush(orderCode, orderId, type));
    const vendorKnewOrder = CONFIRMED_PAYMENT_STATUSES.includes(updated.paymentStatus);
    const vendorUserId = vendorKnewOrder ? await this.vendorUserIdForOrder(type, updated) : null;
    if (vendorUserId) this.notifications.notifyPush(vendorUserId, 'order_cancelled', orderCancelledVendorPush(orderCode, orderId));
    this.notifications.notifyAllAdminsPush(
      'order_cancelled',
      orderCancelledAdminPush(orderCode, orderId, type, 'customer'),
    );

    return type === 'grocery'
      ? this.getGroceryOrder(orderId, { userId: customerId, role: 'customer' })
      : this.getFoodOrder(orderId, { userId: customerId, role: 'customer' });
  }

  private async vendorUserIdForOrder(type: 'grocery' | 'food', order: { vendorId?: string | null; restaurantId?: string }): Promise<string | null> {
    let vendorId = type === 'grocery' ? order.vendorId : undefined;
    if (type === 'food' && order.restaurantId) {
      const [restaurant] = await this.db.select().from(restaurants).where(eq(restaurants.id, order.restaurantId)).limit(1);
      vendorId = restaurant?.vendorId;
    }
    if (!vendorId) return null;
    const [vendor] = await this.db.select().from(vendors).where(eq(vendors.id, vendorId)).limit(1);
    return vendor?.userId ?? null;
  }

  private async recordPendingAffiliateCommission(order: any, type: 'grocery' | 'food') {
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

      let commission = 0;
      if (coupon.affiliateCommissionType === 'order_percentage') {
        commission = Math.round(((order.subtotal * coupon.affiliateCommissionValue) / 100) * 100) / 100;
      } else if (coupon.affiliateCommissionType === 'percentage') {
        commission = Math.round(((order.platformCommission * coupon.affiliateCommissionValue) / 100) * 100) / 100;
      } else {
        commission = Math.min(coupon.affiliateCommissionValue, order.platformCommission);
      }

      if (commission > 0) {
        await this.wallet.recordPendingCommission({
          userId: coupon.beneficiaryUserId,
          amount: commission,
          orderId: order.id,
          orderType: type,
          couponCode: coupon.code,
        });
      }
    } catch (err) {
      console.error('[OrderService] recordPendingAffiliateCommission failed:', err);
    }
  }

  /**
   * Delete any order by admin.
   * Completely removes the order along with its associated items, assignments,
   * status history, payments, settlements, ratings, and scratch cards.
   */
  async deleteOrderByAdmin(adminUserId: string, type: 'grocery' | 'food', orderId: string) {
    const table = type === 'grocery' ? groceryOrders : foodOrders;
    const [order] = await this.db.select().from(table).where(eq(table.id, orderId)).limit(1);
    if (!order) throw new NotFoundException('Order not found');

    // 1. Cancel pending affiliate commissions if any
    try {
      await this.wallet.cancelPendingCommission(type, orderId);
    } catch (err) {
      console.warn('[OrderService] deleteOrderByAdmin: cancelPendingCommission error', err);
    }

    // 2. Clear or unlink wallet transactions
    try {
      await this.db
        .delete(walletTransactions)
        .where(and(eq(walletTransactions.orderId, orderId), eq(walletTransactions.status, 'pending')));
      await this.db
        .update(walletTransactions)
        .set({ orderId: null })
        .where(eq(walletTransactions.orderId, orderId));
    } catch (err) {
      console.warn('[OrderService] deleteOrderByAdmin: walletTransactions cleanup error', err);
    }

    // 3. Delete scratch cards
    try {
      await this.db.delete(scratchCards).where(eq(scratchCards.orderId, orderId));
    } catch (err) {
      console.warn('[OrderService] deleteOrderByAdmin: scratchCards cleanup error', err);
    }

    // 4. Delete vendor discount redemptions
    try {
      await this.db.delete(vendorDiscountRedemptions).where(eq(vendorDiscountRedemptions.orderId, orderId));
    } catch (err) {
      console.warn('[OrderService] deleteOrderByAdmin: vendorDiscountRedemptions cleanup error', err);
    }

    // 5. Delete order line items and allocation attempts
    if (type === 'grocery') {
      await this.db.delete(groceryOrderItems).where(eq(groceryOrderItems.groceryOrderId, orderId));
      await this.db.delete(allocationAttempts).where(eq(allocationAttempts.groceryOrderId, orderId));
    } else {
      await this.db.delete(foodOrderItems).where(eq(foodOrderItems.foodOrderId, orderId));
    }

    // 6. Delete other cascade references
    await this.db
      .delete(foodOrderRatings)
      .where(type === 'grocery' ? eq(foodOrderRatings.groceryOrderId, orderId) : eq(foodOrderRatings.foodOrderId, orderId));
    await this.db
      .delete(settlements)
      .where(type === 'grocery' ? eq(settlements.groceryOrderId, orderId) : eq(settlements.foodOrderId, orderId));
    await this.db
      .delete(payments)
      .where(type === 'grocery' ? eq(payments.groceryOrderId, orderId) : eq(payments.foodOrderId, orderId));
    await this.db
      .delete(deliveryAssignments)
      .where(type === 'grocery' ? eq(deliveryAssignments.groceryOrderId, orderId) : eq(deliveryAssignments.foodOrderId, orderId));
    await this.db
      .delete(orderStatusHistory)
      .where(type === 'grocery' ? eq(orderStatusHistory.groceryOrderId, orderId) : eq(orderStatusHistory.foodOrderId, orderId));

    // 7. Delete the order record itself
    await this.db.delete(table).where(eq(table.id, orderId));

    return { success: true, id: orderId, type };
  }

  async deleteOrderById(adminUserId: string, orderId: string) {
    const [grocery] = await this.db.select().from(groceryOrders).where(eq(groceryOrders.id, orderId)).limit(1);
    if (grocery) {
      return this.deleteOrderByAdmin(adminUserId, 'grocery', orderId);
    }
    const [food] = await this.db.select().from(foodOrders).where(eq(foodOrders.id, orderId)).limit(1);
    if (food) {
      return this.deleteOrderByAdmin(adminUserId, 'food', orderId);
    }
    throw new NotFoundException('Order not found');
  }
}
