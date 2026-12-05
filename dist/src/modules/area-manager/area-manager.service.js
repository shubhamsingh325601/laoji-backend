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
var AreaManagerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AreaManagerService = void 0;
const common_1 = require("@nestjs/common");
const drizzle_orm_1 = require("drizzle-orm");
const bcrypt = __importStar(require("bcryptjs"));
const database_module_1 = require("../../config/database.module");
const schema_1 = require("../../../drizzle/schema");
const notification_service_1 = require("../notification/notification.service");
const handover_escalation_1 = require("../notification/templates/email/handover-escalation");
const catalog_types_1 = require("../catalog/catalog.types");
let AreaManagerService = AreaManagerService_1 = class AreaManagerService {
    db;
    notifications;
    logger = new common_1.Logger(AreaManagerService_1.name);
    constructor(db, notifications) {
        this.db = db;
        this.notifications = notifications;
    }
    async findAll(search) {
        let query = this.db.select().from(schema_1.areaManagers).orderBy((0, drizzle_orm_1.desc)(schema_1.areaManagers.createdAt));
        if (search && search.trim()) {
            const q = `%${search.trim().toLowerCase()}%`;
            return this.db
                .select()
                .from(schema_1.areaManagers)
                .where((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.areaManagers.name, q), (0, drizzle_orm_1.ilike)(schema_1.areaManagers.email, q), (0, drizzle_orm_1.ilike)(schema_1.areaManagers.phone, q), (0, drizzle_orm_1.ilike)(schema_1.areaManagers.pincode, q)))
                .orderBy((0, drizzle_orm_1.desc)(schema_1.areaManagers.createdAt));
        }
        return query;
    }
    async findOne(id) {
        const [manager] = await this.db.select().from(schema_1.areaManagers).where((0, drizzle_orm_1.eq)(schema_1.areaManagers.id, id)).limit(1);
        if (!manager) {
            throw new common_1.NotFoundException(`Area manager not found`);
        }
        return manager;
    }
    async create(dto) {
        const email = dto.email.trim().toLowerCase();
        const [existing] = await this.db.select().from(schema_1.areaManagers).where((0, drizzle_orm_1.eq)(schema_1.areaManagers.email, email)).limit(1);
        if (existing) {
            throw new common_1.BadRequestException(`An Area Manager with email ${email} already exists`);
        }
        const password = dto.password?.trim() || 'Laoji@123';
        const passwordHash = await bcrypt.hash(password, 10);
        const [created] = await this.db
            .insert(schema_1.areaManagers)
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
        const [existingUser] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.email, email)).limit(1);
        if (existingUser) {
            await this.db
                .update(schema_1.users)
                .set({
                name: dto.name.trim(),
                phone: dto.phone.trim(),
                role: 'area_manager',
                passwordHash,
                status: dto.isActive === false ? 'suspended' : 'active',
            })
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, existingUser.id));
        }
        else {
            await this.db.insert(schema_1.users).values({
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
    async update(id, dto) {
        const manager = await this.findOne(id);
        const updateValues = {
            updatedAt: new Date(),
        };
        if (dto.name !== undefined)
            updateValues.name = dto.name.trim();
        if (dto.phone !== undefined)
            updateValues.phone = dto.phone.trim();
        if (dto.pincode !== undefined)
            updateValues.pincode = dto.pincode.trim();
        if (dto.isActive !== undefined)
            updateValues.isActive = dto.isActive;
        if (dto.serviceAreaId !== undefined)
            updateValues.serviceAreaId = dto.serviceAreaId || null;
        let newPasswordHash;
        if (dto.password && dto.password.trim()) {
            newPasswordHash = await bcrypt.hash(dto.password.trim(), 10);
            updateValues.passwordHash = newPasswordHash;
        }
        if (dto.email !== undefined) {
            const email = dto.email.trim().toLowerCase();
            const [duplicate] = await this.db
                .select()
                .from(schema_1.areaManagers)
                .where((0, drizzle_orm_1.eq)(schema_1.areaManagers.email, email))
                .limit(1);
            if (duplicate && duplicate.id !== id) {
                throw new common_1.BadRequestException(`An Area Manager with email ${email} already exists`);
            }
            updateValues.email = email;
        }
        const [updated] = await this.db
            .update(schema_1.areaManagers)
            .set(updateValues)
            .where((0, drizzle_orm_1.eq)(schema_1.areaManagers.id, id))
            .returning();
        const targetEmail = (updateValues.email || manager.email).toLowerCase();
        const [existingUser] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.users.email, targetEmail), (0, drizzle_orm_1.eq)(schema_1.users.phone, updateValues.phone || manager.phone)))
            .limit(1);
        if (existingUser) {
            const userUpdates = {
                role: 'area_manager',
            };
            if (updateValues.name)
                userUpdates.name = updateValues.name;
            if (updateValues.phone)
                userUpdates.phone = updateValues.phone;
            if (updateValues.email)
                userUpdates.email = updateValues.email;
            if (newPasswordHash)
                userUpdates.passwordHash = newPasswordHash;
            if (dto.isActive !== undefined)
                userUpdates.status = dto.isActive ? 'active' : 'suspended';
            await this.db.update(schema_1.users).set(userUpdates).where((0, drizzle_orm_1.eq)(schema_1.users.id, existingUser.id));
        }
        return updated;
    }
    async delete(id) {
        await this.findOne(id);
        await this.db.delete(schema_1.areaManagers).where((0, drizzle_orm_1.eq)(schema_1.areaManagers.id, id));
        return { success: true, message: 'Area manager removed successfully' };
    }
    async getManagerForUser(userId) {
        const [byDirectId] = await this.db.select().from(schema_1.areaManagers).where((0, drizzle_orm_1.eq)(schema_1.areaManagers.id, userId)).limit(1);
        if (byDirectId)
            return byDirectId;
        const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, userId)).limit(1);
        if (user) {
            const [byEmailOrPhone] = await this.db
                .select()
                .from(schema_1.areaManagers)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.areaManagers.email, user.email || ''), (0, drizzle_orm_1.eq)(schema_1.areaManagers.phone, user.phone || '')), (0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)))
                .limit(1);
            if (byEmailOrPhone)
                return byEmailOrPhone;
        }
        const [fallback] = await this.db
            .select()
            .from(schema_1.areaManagers)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.areaManagers.pincode, '325601'), (0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)))
            .limit(1);
        if (fallback)
            return fallback;
        const [anyActive] = await this.db.select().from(schema_1.areaManagers).where((0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)).limit(1);
        if (!anyActive) {
            throw new common_1.NotFoundException('No active Area Manager profile configured.');
        }
        return anyActive;
    }
    async getCoveringServiceArea(manager) {
        if (manager.serviceAreaId) {
            const [sa] = await this.db.select().from(schema_1.serviceAreas).where((0, drizzle_orm_1.eq)(schema_1.serviceAreas.id, manager.serviceAreaId)).limit(1);
            if (sa)
                return sa;
        }
        const [defaultArea] = await this.db.select().from(schema_1.serviceAreas).where((0, drizzle_orm_1.eq)(schema_1.serviceAreas.name, 'Sangod')).limit(1);
        return defaultArea || null;
    }
    async getDashboardStats(userId, fromDate, toDate) {
        const manager = await this.getManagerForUser(userId);
        const serviceArea = await this.getCoveringServiceArea(manager);
        const todayStr = (0, catalog_types_1.istDateString)(new Date());
        const effectiveFrom = fromDate || todayStr;
        const effectiveTo = toDate || todayStr;
        const fromMs = new Date(`${effectiveFrom}T00:00:00+05:30`).getTime();
        const toMs = new Date(`${effectiveTo}T23:59:59.999+05:30`).getTime();
        const allVendors = await this.db.select().from(schema_1.vendors);
        const areaVendors = allVendors.filter((v) => this.isLocationInArea(v.pickupLat, v.pickupLng, v.shopAddress, manager, serviceArea));
        const activeVendorsCount = areaVendors.filter((v) => v.isOpen && v.showInApp).length;
        const closedVendorsCount = areaVendors.filter((v) => !v.isOpen || !v.showInApp).length;
        const allPartners = await this.db.select().from(schema_1.deliveryPartners);
        const areaPartners = allPartners.filter((p) => this.isPartnerInArea(p, manager, serviceArea));
        const activeDeliveryPartnersCount = areaPartners.filter((p) => p.isOnline).length;
        const areaVendorIds = new Set(areaVendors.map((v) => v.id));
        const allRestaurants = await this.db.select().from(schema_1.restaurants);
        const areaRestaurantIds = new Set(allRestaurants
            .filter((r) => areaVendorIds.has(r.vendorId))
            .map((r) => r.id));
        const groceryList = await this.db.select().from(schema_1.groceryOrders);
        const foodList = await this.db.select().from(schema_1.foodOrders);
        const dateFilteredGrocery = groceryList.filter((o) => {
            const orderMs = new Date(o.createdAt).getTime();
            if (orderMs < fromMs || orderMs > toMs)
                return false;
            return o.vendorId ? areaVendorIds.has(o.vendorId) : false;
        });
        const dateFilteredFood = foodList.filter((o) => {
            const orderMs = new Date(o.createdAt).getTime();
            if (orderMs < fromMs || orderMs > toMs)
                return false;
            return o.restaurantId ? areaRestaurantIds.has(o.restaurantId) : false;
        });
        const totalOrdersCount = dateFilteredGrocery.length + dateFilteredFood.length;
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
                phone: '',
                shopAddress: v.shopAddress,
                type: v.type,
                isOpen: v.isOpen,
                showInApp: v.showInApp,
                kycStatus: v.kycStatus,
                radiusKm: v.radiusKm,
            })),
        };
    }
    async getAreaVendors(userId) {
        const manager = await this.getManagerForUser(userId);
        const serviceArea = await this.getCoveringServiceArea(manager);
        const allVendors = await this.db.select().from(schema_1.vendors);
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
    async getAreaOrders(userId, fromDate, toDate) {
        const manager = await this.getManagerForUser(userId);
        const serviceArea = await this.getCoveringServiceArea(manager);
        const todayStr = (0, catalog_types_1.istDateString)(new Date());
        const effectiveFrom = fromDate || todayStr;
        const effectiveTo = toDate || todayStr;
        const fromMs = new Date(`${effectiveFrom}T00:00:00+05:30`).getTime();
        const toMs = new Date(`${effectiveTo}T23:59:59.999+05:30`).getTime();
        const allVendors = await this.db.select().from(schema_1.vendors);
        const areaVendors = allVendors.filter((v) => this.isLocationInArea(v.pickupLat, v.pickupLng, v.shopAddress, manager, serviceArea));
        const areaVendorIds = new Set(areaVendors.map((v) => v.id));
        const allRestaurants = await this.db.select().from(schema_1.restaurants);
        const areaRestaurantIds = new Set(allRestaurants
            .filter((r) => areaVendorIds.has(r.vendorId))
            .map((r) => r.id));
        const groceryList = await this.db.select().from(schema_1.groceryOrders);
        const foodList = await this.db.select().from(schema_1.foodOrders);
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
    async getAreaOrderDetail(userId, orderId, orderType) {
        const manager = await this.getManagerForUser(userId);
        const serviceArea = await this.getCoveringServiceArea(manager);
        if (orderType === 'grocery') {
            const [order] = await this.db.select().from(schema_1.groceryOrders).where((0, drizzle_orm_1.eq)(schema_1.groceryOrders.id, orderId)).limit(1);
            if (!order)
                throw new common_1.NotFoundException('Order not found');
            const items = await this.db.select().from(schema_1.groceryOrderItems).where((0, drizzle_orm_1.eq)(schema_1.groceryOrderItems.groceryOrderId, orderId));
            const [vendor] = order.vendorId
                ? await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, order.vendorId)).limit(1)
                : [];
            const history = await this.db.select().from(schema_1.orderStatusHistory).where((0, drizzle_orm_1.eq)(schema_1.orderStatusHistory.groceryOrderId, orderId));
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
                customerArea: `Pincode ${manager.pincode}`,
            };
        }
        else {
            const [order] = await this.db.select().from(schema_1.foodOrders).where((0, drizzle_orm_1.eq)(schema_1.foodOrders.id, orderId)).limit(1);
            if (!order)
                throw new common_1.NotFoundException('Order not found');
            const items = await this.db.select().from(schema_1.foodOrderItems).where((0, drizzle_orm_1.eq)(schema_1.foodOrderItems.foodOrderId, orderId));
            const [restaurant] = order.restaurantId
                ? await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, order.restaurantId)).limit(1)
                : [];
            const history = await this.db.select().from(schema_1.orderStatusHistory).where((0, drizzle_orm_1.eq)(schema_1.orderStatusHistory.foodOrderId, orderId));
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
                customerArea: `Pincode ${manager.pincode}`,
            };
        }
    }
    async getAreaDeliveryPartners(userId) {
        const manager = await this.getManagerForUser(userId);
        const serviceArea = await this.getCoveringServiceArea(manager);
        const partners = await this.db.select().from(schema_1.deliveryPartners);
        const areaPartners = partners.filter((p) => this.isPartnerInArea(p, manager, serviceArea));
        const userIds = areaPartners.map((p) => p.userId);
        const userRows = userIds.length > 0 ? await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.inArray)(schema_1.users.id, userIds)) : [];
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
    async getAreaHeroBanners(userId) {
        const manager = await this.getManagerForUser(userId);
        const query = await this.db
            .select()
            .from(schema_1.banners)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.banners.placement, 'home'), (0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema_1.banners.pincode, manager.pincode), manager.serviceAreaId ? (0, drizzle_orm_1.eq)(schema_1.banners.serviceAreaId, manager.serviceAreaId) : undefined, (0, drizzle_orm_1.isNull)(schema_1.banners.serviceAreaId))))
            .orderBy((0, drizzle_orm_1.desc)(schema_1.banners.sortOrder), (0, drizzle_orm_1.desc)(schema_1.banners.createdAt));
        return query;
    }
    async createAreaHeroBanner(userId, dto) {
        const manager = await this.getManagerForUser(userId);
        const [created] = await this.db
            .insert(schema_1.banners)
            .values({
            title: dto.title.trim(),
            subtitle: dto.subtitle?.trim() || null,
            imageUrl: dto.imageUrl.trim(),
            link: dto.link?.trim() || null,
            placement: 'home',
            pincode: manager.pincode,
            serviceAreaId: manager.serviceAreaId || null,
            isActive: dto.isActive !== undefined ? dto.isActive : true,
        })
            .returning();
        return created;
    }
    async updateAreaHeroBanner(userId, bannerId, dto) {
        const manager = await this.getManagerForUser(userId);
        const [banner] = await this.db.select().from(schema_1.banners).where((0, drizzle_orm_1.eq)(schema_1.banners.id, bannerId)).limit(1);
        if (!banner) {
            throw new common_1.NotFoundException('Banner not found');
        }
        if (banner.pincode && banner.pincode !== manager.pincode) {
            throw new common_1.ForbiddenException('You can only update banners in your assigned area');
        }
        const updates = {};
        if (dto.title !== undefined)
            updates.title = dto.title.trim();
        if (dto.subtitle !== undefined)
            updates.subtitle = dto.subtitle.trim();
        if (dto.imageUrl !== undefined)
            updates.imageUrl = dto.imageUrl.trim();
        if (dto.link !== undefined)
            updates.link = dto.link.trim();
        if (dto.isActive !== undefined)
            updates.isActive = dto.isActive;
        const [updated] = await this.db.update(schema_1.banners).set(updates).where((0, drizzle_orm_1.eq)(schema_1.banners.id, bannerId)).returning();
        return updated;
    }
    async deleteAreaHeroBanner(userId, bannerId) {
        const manager = await this.getManagerForUser(userId);
        const [banner] = await this.db.select().from(schema_1.banners).where((0, drizzle_orm_1.eq)(schema_1.banners.id, bannerId)).limit(1);
        if (!banner) {
            throw new common_1.NotFoundException('Banner not found');
        }
        if (banner.pincode && banner.pincode !== manager.pincode) {
            throw new common_1.ForbiddenException('You can only delete banners in your assigned area');
        }
        await this.db.delete(schema_1.banners).where((0, drizzle_orm_1.eq)(schema_1.banners.id, bannerId));
        return { success: true, message: 'Hero banner removed for your area' };
    }
    async sendAreaPushNotification(userId, dto) {
        const manager = await this.getManagerForUser(userId);
        const serviceArea = await this.getCoveringServiceArea(manager);
        let recipientUserIds = [];
        if (dto.target === 'vendor') {
            const allVendors = await this.db.select().from(schema_1.vendors);
            const areaVendors = allVendors.filter((v) => this.isLocationInArea(v.pickupLat, v.pickupLng, v.shopAddress, manager, serviceArea));
            recipientUserIds = areaVendors.map((v) => v.userId);
        }
        else if (dto.target === 'delivery_partner') {
            const allPartners = await this.db.select().from(schema_1.deliveryPartners);
            const areaPartners = allPartners.filter((p) => this.isPartnerInArea(p, manager, serviceArea));
            recipientUserIds = areaPartners.map((p) => p.userId);
        }
        else if (dto.target === 'customer') {
            const areaAddresses = await this.db
                .select()
                .from(schema_1.addresses)
                .where((0, drizzle_orm_1.ilike)(schema_1.addresses.formattedAddress, `%${manager.pincode}%`));
            const customerIdsFromAddresses = new Set(areaAddresses.map((a) => a.userId));
            const groceryList = await this.db.select().from(schema_1.groceryOrders).limit(500);
            groceryList.forEach((o) => customerIdsFromAddresses.add(o.customerId));
            recipientUserIds = Array.from(customerIdsFromAddresses);
        }
        this.logger.log(`Area Manager ${manager.name} sending area push to ${recipientUserIds.length} ${dto.target}(s) in pincode ${manager.pincode}`);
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
    async findManagerForPincode(pincode) {
        const targetPin = pincode ? pincode.trim() : '325601';
        const [manager] = await this.db
            .select()
            .from(schema_1.areaManagers)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.areaManagers.pincode, targetPin), (0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)))
            .limit(1);
        if (manager)
            return manager;
        if (targetPin !== '325601') {
            const [fallback] = await this.db
                .select()
                .from(schema_1.areaManagers)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.areaManagers.pincode, '325601'), (0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)))
                .limit(1);
            if (fallback)
                return fallback;
        }
        const [anyActive] = await this.db.select().from(schema_1.areaManagers).where((0, drizzle_orm_1.eq)(schema_1.areaManagers.isActive, true)).limit(1);
        return anyActive || null;
    }
    async dispatchHandoverEscalation(params) {
        const manager = await this.findManagerForPincode(params.pincode);
        if (!manager) {
            this.logger.warn(`No active Area Manager found to receive handover escalation for order ${params.orderCode}`);
            return { sent: false, reason: 'No active Area Manager found' };
        }
        const emailTemplate = (0, handover_escalation_1.handoverEscalationEmail)(params);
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
    isLocationInArea(lat, lng, address, manager, serviceArea) {
        if (serviceArea && lat != null && lng != null) {
            const dist = (0, catalog_types_1.haversineKm)(serviceArea.centerLat, serviceArea.centerLng, lat, lng);
            if (dist <= (serviceArea.radiusKm || 10))
                return true;
        }
        if (address && manager.pincode && address.includes(manager.pincode)) {
            return true;
        }
        if (manager.pincode === '325601' || !manager.pincode) {
            return true;
        }
        return false;
    }
    isPartnerInArea(partner, manager, serviceArea) {
        if (serviceArea && partner.currentLat != null && partner.currentLng != null) {
            const dist = (0, catalog_types_1.haversineKm)(serviceArea.centerLat, serviceArea.centerLng, partner.currentLat, partner.currentLng);
            if (dist <= (serviceArea.radiusKm || 10))
                return true;
        }
        return true;
    }
    formatOrderWithoutCustomer(order, type, vendorsOrRestaurants) {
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
        };
    }
};
exports.AreaManagerService = AreaManagerService;
exports.AreaManagerService = AreaManagerService = AreaManagerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DRIZZLE)),
    __metadata("design:paramtypes", [Object, notification_service_1.NotificationService])
], AreaManagerService);
//# sourceMappingURL=area-manager.service.js.map