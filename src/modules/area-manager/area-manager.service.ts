import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gt, gte, ilike, inArray, isNull, lte, or } from 'drizzle-orm';
import * as bcrypt from 'bcryptjs';
import type { Db } from '../../config/database.module';
import { DRIZZLE } from '../../config/database.module';
import {
  addresses,
  areaManagers,
  banners,
  deliveryPartners,
  foodOrderItems,
  foodOrders,
  groceryOrderItems,
  groceryOrders,
  orderStatusHistory,
  restaurants,
  serviceAreas,
  users,
  vendors,
} from '../../../drizzle/schema';
import { CreateAreaManagerDto } from './dto/create-area-manager.dto';
import { UpdateAreaManagerDto } from './dto/update-area-manager.dto';
import { CreateAreaBannerDto, UpdateAreaBannerDto } from './dto/area-banner.dto';
import { SendAreaPushDto } from './dto/area-push.dto';
import { NotificationService } from '../notification/notification.service';
import { handoverEscalationEmail, HandoverEscalationParams } from '../notification/templates/email/handover-escalation';
import { haversineKm, istDateString } from '../catalog/catalog.types';

@Injectable()
export class AreaManagerService {
  private readonly logger = new Logger(AreaManagerService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly notifications: NotificationService,
  ) {}

  // --------------------------------------------------------------------------
  // Admin CRUD for Area Managers
  // --------------------------------------------------------------------------

  async findAll(search?: string) {
    let query = this.db.select().from(areaManagers).orderBy(desc(areaManagers.createdAt));

    if (search && search.trim()) {
      const q = `%${search.trim().toLowerCase()}%`;
      return this.db
        .select()
        .from(areaManagers)
        .where(or(ilike(areaManagers.name, q), ilike(areaManagers.email, q), ilike(areaManagers.phone, q), ilike(areaManagers.pincode, q)))
        .orderBy(desc(areaManagers.createdAt));
    }

    return query;
  }

  async findOne(id: string) {
    const [manager] = await this.db.select().from(areaManagers).where(eq(areaManagers.id, id)).limit(1);
    if (!manager) {
      throw new NotFoundException(`Area manager not found`);
    }
    return manager;
  }

  async create(dto: CreateAreaManagerDto) {
    const email = dto.email.trim().toLowerCase();
    const [existing] = await this.db.select().from(areaManagers).where(eq(areaManagers.email, email)).limit(1);
    if (existing) {
      throw new BadRequestException(`An Area Manager with email ${email} already exists`);
    }

    const password = dto.password?.trim() || 'Laoji@123';
    const passwordHash = await bcrypt.hash(password, 10);

    const [created] = await this.db
      .insert(areaManagers)
      .values({
        name: dto.name.trim(),
        email,
        phone: dto.phone.trim(),
        pincode: dto.pincode ? dto.pincode.trim() : '325601',
        passwordHash,
        serviceAreaId: dto.serviceAreaId || null,
        isActive: dto.isActive !== undefined ? dto.isActive : true,
      })
      .returning();

    // Sync to users table
    const [existingUser] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existingUser) {
      await this.db
        .update(users)
        .set({
          name: dto.name.trim(),
          phone: dto.phone.trim(),
          role: 'area_manager',
          passwordHash,
          status: dto.isActive === false ? 'suspended' : 'active',
        })
        .where(eq(users.id, existingUser.id));
    } else {
      await this.db.insert(users).values({
        name: dto.name.trim(),
        email,
        phone: dto.phone.trim(),
        role: 'area_manager',
        passwordHash,
        status: dto.isActive === false ? 'suspended' : 'active',
      });
    }

    return created;
  }

  async update(id: string, dto: UpdateAreaManagerDto) {
    const manager = await this.findOne(id);

    const updateValues: Partial<typeof areaManagers.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (dto.name !== undefined) updateValues.name = dto.name.trim();
    if (dto.phone !== undefined) updateValues.phone = dto.phone.trim();
    if (dto.pincode !== undefined) updateValues.pincode = dto.pincode.trim();
    if (dto.isActive !== undefined) updateValues.isActive = dto.isActive;
    if (dto.serviceAreaId !== undefined) updateValues.serviceAreaId = dto.serviceAreaId || null;

    let newPasswordHash: string | undefined;
    if (dto.password && dto.password.trim()) {
      newPasswordHash = await bcrypt.hash(dto.password.trim(), 10);
      updateValues.passwordHash = newPasswordHash;
    }

    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      const [duplicate] = await this.db
        .select()
        .from(areaManagers)
        .where(eq(areaManagers.email, email))
        .limit(1);
      if (duplicate && duplicate.id !== id) {
        throw new BadRequestException(`An Area Manager with email ${email} already exists`);
      }
      updateValues.email = email;
    }

    const [updated] = await this.db
      .update(areaManagers)
      .set(updateValues)
      .where(eq(areaManagers.id, id))
      .returning();

    // Sync to users table if email or phone or password or status changed
    const targetEmail = (updateValues.email || manager.email).toLowerCase();
    const [existingUser] = await this.db
      .select()
      .from(users)
      .where(or(ilike(users.email, targetEmail), eq(users.phone, updateValues.phone || manager.phone)))
      .limit(1);

    if (existingUser) {
      const userUpdates: Partial<typeof users.$inferInsert> = {
        role: 'area_manager',
      };
      if (updateValues.name) userUpdates.name = updateValues.name;
      if (updateValues.phone) userUpdates.phone = updateValues.phone;
      if (updateValues.email) userUpdates.email = updateValues.email;
      if (newPasswordHash) userUpdates.passwordHash = newPasswordHash;
      if (dto.isActive !== undefined) userUpdates.status = dto.isActive ? 'active' : 'suspended';
      await this.db.update(users).set(userUpdates).where(eq(users.id, existingUser.id));
    }

    return updated;
  }

  async delete(id: string) {
    await this.findOne(id);
    await this.db.delete(areaManagers).where(eq(areaManagers.id, id));
    return { success: true, message: 'Area manager removed successfully' };
  }

  // --------------------------------------------------------------------------
  // Area Manager Resolution Helpers
  // --------------------------------------------------------------------------

  async getManagerForUser(userId: string) {
    // 1. Direct match on area_managers.id
    const [byDirectId] = await this.db.select().from(areaManagers).where(eq(areaManagers.id, userId)).limit(1);
    if (byDirectId) return byDirectId;

    // 2. Look up user row
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (user) {
      const [byEmailOrPhone] = await this.db
        .select()
        .from(areaManagers)
        .where(
          and(
            or(
              ilike(areaManagers.email, user.email || ''),
              eq(areaManagers.phone, user.phone || ''),
            ),
            eq(areaManagers.isActive, true),
          ),
        )
        .limit(1);
      if (byEmailOrPhone) return byEmailOrPhone;
    }

    // 3. Fallback for admin or Sangod zone
    const [fallback] = await this.db
      .select()
      .from(areaManagers)
      .where(and(eq(areaManagers.pincode, '325601'), eq(areaManagers.isActive, true)))
      .limit(1);

    if (fallback) return fallback;

    const [anyActive] = await this.db.select().from(areaManagers).where(eq(areaManagers.isActive, true)).limit(1);
    if (!anyActive) {
      throw new NotFoundException('No active Area Manager profile configured.');
    }
    return anyActive;
  }

  private async getCoveringServiceArea(manager: typeof areaManagers.$inferSelect) {
    if (manager.serviceAreaId) {
      const [sa] = await this.db.select().from(serviceAreas).where(eq(serviceAreas.id, manager.serviceAreaId)).limit(1);
      if (sa) return sa;
    }
    // Sangod area as default
    const [defaultArea] = await this.db.select().from(serviceAreas).where(eq(serviceAreas.name, 'Sangod')).limit(1);
    return defaultArea || null;
  }

  // --------------------------------------------------------------------------
  // Area-Scoped Dashboard Stats
  // --------------------------------------------------------------------------

  async getDashboardStats(userId: string, fromDate?: string, toDate?: string) {
    const manager = await this.getManagerForUser(userId);
    const serviceArea = await this.getCoveringServiceArea(manager);

    const todayStr = istDateString(new Date());
    const effectiveFrom = fromDate || todayStr;
    const effectiveTo = toDate || todayStr;

    const fromMs = new Date(`${effectiveFrom}T00:00:00+05:30`).getTime();
    const toMs = new Date(`${effectiveTo}T23:59:59.999+05:30`).getTime();

    // 1. Fetch Vendors in Area
    const allVendors = await this.db.select().from(vendors);
    const areaVendors = allVendors.filter((v) => this.isLocationInArea(v.pickupLat, v.pickupLng, v.shopAddress, manager, serviceArea));
    const activeVendorsCount = areaVendors.filter((v) => v.isOpen && v.showInApp).length;
    const closedVendorsCount = areaVendors.filter((v) => !v.isOpen || !v.showInApp).length;

    // 2. Fetch Delivery Partners in Area
    const allPartners = await this.db.select().from(deliveryPartners);
    const areaPartners = allPartners.filter((p) => this.isPartnerInArea(p, manager, serviceArea));
    const activeDeliveryPartnersCount = areaPartners.filter((p) => p.isOnline).length;

    // 3. Fetch Orders in Area within Date Range
    const areaVendorIds = new Set(areaVendors.map((v) => v.id));
    const allRestaurants = await this.db.select().from(restaurants);
    const areaRestaurantIds = new Set(
      allRestaurants
        .filter((r) => areaVendorIds.has(r.vendorId))
        .map((r) => r.id),
    );

    const groceryList = await this.db.select().from(groceryOrders);
    const foodList = await this.db.select().from(foodOrders);

    const dateFilteredGrocery = groceryList.filter((o) => {
      const orderMs = new Date(o.createdAt).getTime();
      if (orderMs < fromMs || orderMs > toMs) return false;
      return o.vendorId ? areaVendorIds.has(o.vendorId) : false;
    });

    const dateFilteredFood = foodList.filter((o) => {
      const orderMs = new Date(o.createdAt).getTime();
      if (orderMs < fromMs || orderMs > toMs) return false;
      return o.restaurantId ? areaRestaurantIds.has(o.restaurantId) : false;
    });

    const totalOrdersCount = dateFilteredGrocery.length + dateFilteredFood.length;

    // Format orders strictly WITHOUT customer details
    const recentOrders = [
      ...dateFilteredGrocery.map((o) => this.formatOrderWithoutCustomer(o, 'grocery', areaVendors)),
      ...dateFilteredFood.map((o) => this.formatOrderWithoutCustomer(o, 'food', allRestaurants)),
    ].sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime());

    return {
      manager: {
        id: manager.id,
        name: manager.name,
        email: manager.email,
        phone: manager.phone,
        pincode: manager.pincode,
        zoneName: serviceArea?.name || `Zone ${manager.pincode}`,
      },
      filters: {
        fromDate: effectiveFrom,
        toDate: effectiveTo,
        isDefaultToday: effectiveFrom === todayStr && effectiveTo === todayStr,
      },
      stats: {
        activeVendors: activeVendorsCount,
        closedVendors: closedVendorsCount,
        totalVendors: areaVendors.length,
        activeDeliveryPartners: activeDeliveryPartnersCount,
        totalDeliveryPartners: areaPartners.length,
        totalOrders: totalOrdersCount,
      },
      orders: recentOrders,
      vendors: areaVendors.map((v) => ({
        id: v.id,
        businessName: v.businessName,
        ownerName: v.ownerName,
        phone: '', // Protect vendor personal phone if desired or provide business phone
        shopAddress: v.shopAddress,
        type: v.type,
        isOpen: v.isOpen,
        showInApp: v.showInApp,
        kycStatus: v.kycStatus,
        radiusKm: v.radiusKm,
      })),
    };
  }

  // --------------------------------------------------------------------------
  // Area Vendors List
  // --------------------------------------------------------------------------

  async getAreaVendors(userId: string) {
    const manager = await this.getManagerForUser(userId);
    const serviceArea = await this.getCoveringServiceArea(manager);

    const allVendors = await this.db.select().from(vendors);
    return allVendors
      .filter((v) => this.isLocationInArea(v.pickupLat, v.pickupLng, v.shopAddress, manager, serviceArea))
      .map((v) => ({
        id: v.id,
        businessName: v.businessName,
        ownerName: v.ownerName,
        shopAddress: v.shopAddress,
        type: v.type,
        isOpen: v.isOpen,
        showInApp: v.showInApp,
        kycStatus: v.kycStatus,
        radiusKm: v.radiusKm,
        pickupLat: v.pickupLat,
        pickupLng: v.pickupLng,
        createdAt: v.createdAt,
      }));
  }

  // --------------------------------------------------------------------------
  // Area Orders List & Details (WITHOUT Customer Details)
  // --------------------------------------------------------------------------

  async getAreaOrders(userId: string, fromDate?: string, toDate?: string) {
    const manager = await this.getManagerForUser(userId);
    const serviceArea = await this.getCoveringServiceArea(manager);

    const todayStr = istDateString(new Date());
    const effectiveFrom = fromDate || todayStr;
    const effectiveTo = toDate || todayStr;

    const fromMs = new Date(`${effectiveFrom}T00:00:00+05:30`).getTime();
    const toMs = new Date(`${effectiveTo}T23:59:59.999+05:30`).getTime();

    const allVendors = await this.db.select().from(vendors);
    const areaVendors = allVendors.filter((v) => this.isLocationInArea(v.pickupLat, v.pickupLng, v.shopAddress, manager, serviceArea));
    const areaVendorIds = new Set(areaVendors.map((v) => v.id));

    const allRestaurants = await this.db.select().from(restaurants);
    const areaRestaurantIds = new Set(
      allRestaurants
        .filter((r) => areaVendorIds.has(r.vendorId))
        .map((r) => r.id),
    );

    const groceryList = await this.db.select().from(groceryOrders);
    const foodList = await this.db.select().from(foodOrders);

    const dateFilteredGrocery = groceryList.filter((o) => {
      const orderMs = new Date(o.createdAt).getTime();
      return orderMs >= fromMs && orderMs <= toMs && o.vendorId && areaVendorIds.has(o.vendorId);
    });

    const dateFilteredFood = foodList.filter((o) => {
      const orderMs = new Date(o.createdAt).getTime();
      return orderMs >= fromMs && orderMs <= toMs && o.restaurantId && areaRestaurantIds.has(o.restaurantId);
    });

    return [
      ...dateFilteredGrocery.map((o) => this.formatOrderWithoutCustomer(o, 'grocery', areaVendors)),
      ...dateFilteredFood.map((o) => this.formatOrderWithoutCustomer(o, 'food', allRestaurants)),
    ].sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime());
  }

  async getAreaOrderDetail(userId: string, orderId: string, orderType: 'grocery' | 'food') {
    const manager = await this.getManagerForUser(userId);
    const serviceArea = await this.getCoveringServiceArea(manager);

    if (orderType === 'grocery') {
      const [order] = await this.db.select().from(groceryOrders).where(eq(groceryOrders.id, orderId)).limit(1);
      if (!order) throw new NotFoundException('Order not found');

      const items = await this.db.select().from(groceryOrderItems).where(eq(groceryOrderItems.groceryOrderId, orderId));
      const [vendor] = order.vendorId
        ? await this.db.select().from(vendors).where(eq(vendors.id, order.vendorId)).limit(1)
        : [];
      const history = await this.db.select().from(orderStatusHistory).where(eq(orderStatusHistory.groceryOrderId, orderId));

      return {
        id: order.id,
        code: order.id.slice(0, 8).toUpperCase(),
        type: 'grocery',
        status: order.status,
        vendor: vendor ? { id: vendor.id, businessName: vendor.businessName, shopAddress: vendor.shopAddress } : null,
        total: order.total,
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        paymentStatus: order.paymentStatus,
        placedAt: order.createdAt,
        items: items.map((i) => ({
          id: i.id,
          productId: i.productId,
          qty: i.qty,
          unitPrice: i.unitPrice,
          total: i.qty * i.unitPrice,
        })),
        timeline: history.map((h) => ({
          status: h.status,
          actorRole: h.actorRole,
          changedAt: h.changedAt,
        })),
        // Customer details intentionally redacted
        customerArea: `Pincode ${manager.pincode}`,
      };
    } else {
      const [order] = await this.db.select().from(foodOrders).where(eq(foodOrders.id, orderId)).limit(1);
      if (!order) throw new NotFoundException('Order not found');

      const items = await this.db.select().from(foodOrderItems).where(eq(foodOrderItems.foodOrderId, orderId));
      const [restaurant] = order.restaurantId
        ? await this.db.select().from(restaurants).where(eq(restaurants.id, order.restaurantId)).limit(1)
        : [];
      const history = await this.db.select().from(orderStatusHistory).where(eq(orderStatusHistory.foodOrderId, orderId));

      return {
        id: order.id,
        code: order.id.slice(0, 8).toUpperCase(),
        type: 'food',
        status: order.status,
        vendor: restaurant ? { id: restaurant.id, businessName: restaurant.name, shopAddress: '' } : null,
        total: order.total,
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        paymentStatus: order.paymentStatus,
        placedAt: order.createdAt,
        items: items.map((i) => ({
          id: i.id,
          menuItemId: i.menuItemId,
          qty: i.qty,
          unitPrice: i.unitPrice,
          total: i.qty * i.unitPrice,
        })),
        timeline: history.map((h) => ({
          status: h.status,
          actorRole: h.actorRole,
          changedAt: h.changedAt,
        })),
        // Customer details intentionally redacted
        customerArea: `Pincode ${manager.pincode}`,
      };
    }
  }

  // --------------------------------------------------------------------------
  // Area Delivery Partners
  // --------------------------------------------------------------------------

  async getAreaDeliveryPartners(userId: string) {
    const manager = await this.getManagerForUser(userId);
    const serviceArea = await this.getCoveringServiceArea(manager);

    const partners = await this.db.select().from(deliveryPartners);
    const areaPartners = partners.filter((p) => this.isPartnerInArea(p, manager, serviceArea));

    const userIds = areaPartners.map((p) => p.userId);
    const userRows = userIds.length > 0 ? await this.db.select().from(users).where(inArray(users.id, userIds)) : [];
    const userById = new Map(userRows.map((u) => [u.id, u]));

    return areaPartners.map((p) => {
      const u = userById.get(p.userId);
      return {
        id: p.id,
        userId: p.userId,
        name: u?.name || 'Rider',
        phone: u?.phone || '',
        vehicleType: p.vehicleType,
        vehicleNumber: p.vehicleNumber,
        vehicleModel: p.vehicleModel,
        isOnline: p.isOnline,
        kycStatus: p.kycStatus,
        createdAt: p.createdAt,
      };
    });
  }

  // --------------------------------------------------------------------------
  // Area-Scoped Hero Banners
  // --------------------------------------------------------------------------

  async getAreaHeroBanners(userId: string) {
    const manager = await this.getManagerForUser(userId);
    const query = await this.db
      .select()
      .from(banners)
      .where(
        and(
          eq(banners.placement, 'home'),
          or(
            eq(banners.pincode, manager.pincode),
            manager.serviceAreaId ? eq(banners.serviceAreaId, manager.serviceAreaId) : undefined,
            isNull(banners.serviceAreaId),
          ),
        ),
      )
      .orderBy(desc(banners.sortOrder), desc(banners.createdAt));

    return query;
  }

  async createAreaHeroBanner(userId: string, dto: CreateAreaBannerDto) {
    const manager = await this.getManagerForUser(userId);

    const [created] = await this.db
      .insert(banners)
      .values({
        title: dto.title.trim(),
        subtitle: dto.subtitle?.trim() || null,
        imageUrl: dto.imageUrl.trim(),
        link: dto.link?.trim() || null,
        placement: 'home', // Hero section only
        pincode: manager.pincode,
        serviceAreaId: manager.serviceAreaId || null,
        isActive: dto.isActive !== undefined ? dto.isActive : true,
      })
      .returning();

    return created;
  }

  async updateAreaHeroBanner(userId: string, bannerId: string, dto: UpdateAreaBannerDto) {
    const manager = await this.getManagerForUser(userId);
    const [banner] = await this.db.select().from(banners).where(eq(banners.id, bannerId)).limit(1);

    if (!banner) {
      throw new NotFoundException('Banner not found');
    }

    // Ensure banner is scoped to their area
    if (banner.pincode && banner.pincode !== manager.pincode) {
      throw new ForbiddenException('You can only update banners in your assigned area');
    }

    const updates: Partial<typeof banners.$inferInsert> = {};
    if (dto.title !== undefined) updates.title = dto.title.trim();
    if (dto.subtitle !== undefined) updates.subtitle = dto.subtitle.trim();
    if (dto.imageUrl !== undefined) updates.imageUrl = dto.imageUrl.trim();
    if (dto.link !== undefined) updates.link = dto.link.trim();
    if (dto.isActive !== undefined) updates.isActive = dto.isActive;

    const [updated] = await this.db.update(banners).set(updates).where(eq(banners.id, bannerId)).returning();
    return updated;
  }

  async deleteAreaHeroBanner(userId: string, bannerId: string) {
    const manager = await this.getManagerForUser(userId);
    const [banner] = await this.db.select().from(banners).where(eq(banners.id, bannerId)).limit(1);

    if (!banner) {
      throw new NotFoundException('Banner not found');
    }

    if (banner.pincode && banner.pincode !== manager.pincode) {
      throw new ForbiddenException('You can only delete banners in your assigned area');
    }

    await this.db.delete(banners).where(eq(banners.id, bannerId));
    return { success: true, message: 'Hero banner removed for your area' };
  }

  // --------------------------------------------------------------------------
  // Area Push Notifications (Targeted to Customers, Vendors, or Riders in Area)
  // --------------------------------------------------------------------------

  async sendAreaPushNotification(userId: string, dto: SendAreaPushDto) {
    const manager = await this.getManagerForUser(userId);
    const serviceArea = await this.getCoveringServiceArea(manager);

    let recipientUserIds: string[] = [];

    if (dto.target === 'vendor') {
      const allVendors = await this.db.select().from(vendors);
      const areaVendors = allVendors.filter((v) => this.isLocationInArea(v.pickupLat, v.pickupLng, v.shopAddress, manager, serviceArea));
      recipientUserIds = areaVendors.map((v) => v.userId);
    } else if (dto.target === 'delivery_partner') {
      const allPartners = await this.db.select().from(deliveryPartners);
      const areaPartners = allPartners.filter((p) => this.isPartnerInArea(p, manager, serviceArea));
      recipientUserIds = areaPartners.map((p) => p.userId);
    } else if (dto.target === 'customer') {
      // Find customer addresses in this pincode or area
      const areaAddresses = await this.db
        .select()
        .from(addresses)
        .where(ilike(addresses.formattedAddress, `%${manager.pincode}%`));
      const customerIdsFromAddresses = new Set(areaAddresses.map((a) => a.userId));

      // Also customers who placed orders in this area
      const groceryList = await this.db.select().from(groceryOrders).limit(500);
      groceryList.forEach((o) => customerIdsFromAddresses.add(o.customerId));

      recipientUserIds = Array.from(customerIdsFromAddresses);
    }

    this.logger.log(
      `Area Manager ${manager.name} sending area push to ${recipientUserIds.length} ${dto.target}(s) in pincode ${manager.pincode}`,
    );

    let sentCount = 0;
    for (const uid of recipientUserIds) {
      this.notifications.notifyPush(uid, 'area_manager_broadcast', {
        title: dto.title,
        body: dto.message,
        imageUrl: dto.imageUrl,
        data: {
          type: 'area_broadcast',
          target: dto.target,
          pincode: manager.pincode,
          link: dto.link || '',
        },
      });
      sentCount++;
    }

    return {
      success: true,
      target: dto.target,
      sentCount,
      pincode: manager.pincode,
      message: `Push notification dispatched to ${sentCount} ${dto.target}(s) in area ${manager.pincode}.`,
    };
  }

  // --------------------------------------------------------------------------
  // Escalations & Utility
  // --------------------------------------------------------------------------

  async findManagerForPincode(pincode?: string) {
    const targetPin = pincode ? pincode.trim() : '325601';

    const [manager] = await this.db
      .select()
      .from(areaManagers)
      .where(and(eq(areaManagers.pincode, targetPin), eq(areaManagers.isActive, true)))
      .limit(1);

    if (manager) return manager;

    if (targetPin !== '325601') {
      const [fallback] = await this.db
        .select()
        .from(areaManagers)
        .where(and(eq(areaManagers.pincode, '325601'), eq(areaManagers.isActive, true)))
        .limit(1);
      if (fallback) return fallback;
    }

    const [anyActive] = await this.db.select().from(areaManagers).where(eq(areaManagers.isActive, true)).limit(1);
    return anyActive || null;
  }

  async dispatchHandoverEscalation(params: HandoverEscalationParams) {
    const manager = await this.findManagerForPincode(params.pincode);
    if (!manager) {
      this.logger.warn(`No active Area Manager found to receive handover escalation for order ${params.orderCode}`);
      return { sent: false, reason: 'No active Area Manager found' };
    }

    const emailTemplate = handoverEscalationEmail(params);
    this.logger.log(`Dispatching Handover Escalation for Order ${params.orderCode} to Area Manager ${manager.name} (${manager.email})`);
    const result = await this.notifications.sendDirectEmail(manager.email, emailTemplate);

    return {
      sent: result.ok,
      manager: {
        id: manager.id,
        name: manager.name,
        email: manager.email,
        phone: manager.phone,
        pincode: manager.pincode,
      },
    };
  }

  private isLocationInArea(
    lat: number | null | undefined,
    lng: number | null | undefined,
    address: string | null | undefined,
    manager: typeof areaManagers.$inferSelect,
    serviceArea: typeof serviceAreas.$inferSelect | null,
  ): boolean {
    if (serviceArea && lat != null && lng != null) {
      const dist = haversineKm(serviceArea.centerLat, serviceArea.centerLng, lat, lng);
      if (dist <= (serviceArea.radiusKm || 10)) return true;
    }
    if (address && manager.pincode && address.includes(manager.pincode)) {
      return true;
    }
    // Default to true for single active market (Sangod)
    if (manager.pincode === '325601' || !manager.pincode) {
      return true;
    }
    return false;
  }

  private isPartnerInArea(
    partner: typeof deliveryPartners.$inferSelect,
    manager: typeof areaManagers.$inferSelect,
    serviceArea: typeof serviceAreas.$inferSelect | null,
  ): boolean {
    if (serviceArea && partner.currentLat != null && partner.currentLng != null) {
      const dist = haversineKm(serviceArea.centerLat, serviceArea.centerLng, partner.currentLat, partner.currentLng);
      if (dist <= (serviceArea.radiusKm || 10)) return true;
    }
    // Default to true if partner is in primary market
    return true;
  }

  private formatOrderWithoutCustomer(
    order: any,
    type: 'grocery' | 'food',
    vendorsOrRestaurants: any[],
  ) {
    const vendorId = order.vendorId || order.restaurantId;
    const vendorObj = vendorsOrRestaurants.find((v) => v.id === vendorId);
    const vendorName = vendorObj?.businessName || vendorObj?.name || 'Local Store';

    return {
      id: order.id,
      code: order.id.slice(0, 8).toUpperCase(),
      type,
      status: order.status,
      vendorId,
      vendorName,
      total: order.total || 0,
      subtotal: order.subtotal || 0,
      deliveryFee: order.deliveryFee || 0,
      paymentStatus: order.paymentStatus || 'unknown',
      placedAt: order.createdAt,
      deliveredAt: order.deliveredAt || null,
      // Strictly omit customer name, customer phone, delivery address
    };
  }
}
