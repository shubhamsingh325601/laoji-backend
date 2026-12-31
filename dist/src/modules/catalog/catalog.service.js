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
exports.CatalogService = void 0;
const common_1 = require("@nestjs/common");
const drizzle_orm_1 = require("drizzle-orm");
const bcrypt = __importStar(require("bcryptjs"));
const crypto_1 = require("crypto");
const database_module_1 = require("../../config/database.module");
const schema_1 = require("../../../drizzle/schema");
const catalog_types_1 = require("./catalog.types");
const product_forms_1 = require("./product-forms");
const grocery_sizes_service_1 = require("./grocery-sizes.service");
const catalog_ownership_1 = require("./catalog-ownership");
const meal_slots_1 = require("./meal-slots");
const notification_service_1 = require("../notification/notification.service");
const vendor_discounts_service_1 = require("../vendor-discounts/vendor-discounts.service");
const revenue_config_service_1 = require("../revenue/revenue-config.service");
const uploads_service_1 = require("../uploads/uploads.service");
const product_suggestion_1 = require("../notification/templates/push/product-suggestion");
const category_suggestion_1 = require("../notification/templates/push/category-suggestion");
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
let CatalogService = class CatalogService {
    db;
    notifications;
    vendorDiscounts;
    uploads;
    revenueConfig;
    grocerySizes;
    constructor(db, notifications, vendorDiscounts, uploads, revenueConfig, grocerySizes) {
        this.db = db;
        this.notifications = notifications;
        this.vendorDiscounts = vendorDiscounts;
        this.uploads = uploads;
        this.revenueConfig = revenueConfig;
        this.grocerySizes = grocerySizes;
    }
    async resolveVendorCommission(vendorId) {
        try {
            if (this.revenueConfig) {
                const resolved = await this.revenueConfig.resolve(vendorId, null);
                return {
                    commissionPct: Math.round(resolved.commissionPct * 100 * 10) / 10,
                    commissionType: resolved.commissionType ?? 'percentage',
                    commissionFixed: resolved.commissionType === 'fixed' ? (resolved.commissionFixed ?? 0) : null,
                };
            }
            const rows = await this.db.select().from(schema_1.revenueConfig).where((0, drizzle_orm_1.lte)(schema_1.revenueConfig.effectiveFrom, new Date()));
            const latest = (candidates) => candidates.length ? candidates.reduce((a, b) => (a.effectiveFrom > b.effectiveFrom ? a : b)) : null;
            const vendorRule = latest(rows.filter((r) => r.scope === 'vendor' && r.scopeRefId === vendorId));
            if (vendorRule) {
                const ct = vendorRule.commissionType === 'fixed' ? 'fixed' : 'percentage';
                return {
                    commissionPct: Math.round(vendorRule.commissionPct * 100 * 10) / 10,
                    commissionType: ct,
                    commissionFixed: ct === 'fixed' ? (vendorRule.commissionFixed ?? 0) : null,
                };
            }
            const globalRule = latest(rows.filter((r) => r.scope === 'global'));
            if (globalRule) {
                const ct = globalRule.commissionType === 'fixed' ? 'fixed' : 'percentage';
                return {
                    commissionPct: Math.round(globalRule.commissionPct * 100 * 10) / 10,
                    commissionType: ct,
                    commissionFixed: ct === 'fixed' ? (globalRule.commissionFixed ?? 0) : null,
                };
            }
        }
        catch {
        }
        return { commissionPct: 10, commissionType: 'percentage', commissionFixed: null };
    }
    async resolveVendorCommissionPct(vendorId) {
        const res = await this.resolveVendorCommission(vendorId);
        return res.commissionPct;
    }
    async computeDishAvgPrepTimeMap(restaurantIds) {
        const map = new Map();
        if (!restaurantIds.length)
            return map;
        try {
            const rows = await this.db
                .select({
                restaurantId: schema_1.menuCategories.restaurantId,
                avgPrep: (0, drizzle_orm_1.sql) `round(avg(${schema_1.menuItems.prepTimeMinutes}))::int`,
            })
                .from(schema_1.menuItems)
                .innerJoin(schema_1.menuCategories, (0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, schema_1.menuCategories.id))
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.menuCategories.restaurantId, restaurantIds), (0, drizzle_orm_1.eq)(schema_1.menuItems.isAvailable, true), (0, drizzle_orm_1.gt)(schema_1.menuItems.prepTimeMinutes, 0)))
                .groupBy(schema_1.menuCategories.restaurantId);
            for (const r of rows) {
                const val = Number(r.avgPrep);
                if (Number.isFinite(val) && val > 0)
                    map.set(r.restaurantId, Math.round(val));
            }
        }
        catch {
        }
        return map;
    }
    async getVendorByUserId(userId) {
        const [row] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.userId, userId)).limit(1);
        if (!row)
            return null;
        const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, userId)).limit(1);
        const [rest] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, row.id)).limit(1);
        let ratingAvg = 0;
        let ratingCount = 0;
        if (rest) {
            const [agg] = await this.db
                .select({
                count: (0, drizzle_orm_1.sql) `count(*)::int`,
                avg: (0, drizzle_orm_1.sql) `coalesce(avg(${schema_1.foodOrderRatings.rating}), 0)::float`,
            })
                .from(schema_1.foodOrderRatings)
                .where((0, drizzle_orm_1.eq)(schema_1.foodOrderRatings.restaurantId, rest.id));
            if (agg && Number(agg.count) > 0) {
                ratingAvg = Math.round(Number(agg.avg) * 10) / 10;
                ratingCount = Number(agg.count);
            }
        }
        const isOpenNow = (0, catalog_types_1.isVendorOpenNow)(row);
        const comm = await this.resolveVendorCommission(row.id);
        const dishAvgMap = rest ? await this.computeDishAvgPrepTimeMap([rest.id]) : new Map();
        const dishAvgPrepTimeMinutes = rest ? (dishAvgMap.get(rest.id) ?? null) : null;
        const customAvgPrepTimeMinutes = row.avgPrepTimeMinutes ?? null;
        const avgPrepTimeMinutes = customAvgPrepTimeMinutes ?? dishAvgPrepTimeMinutes;
        return {
            ...row,
            commissionPct: comm.commissionPct,
            commissionType: comm.commissionType,
            commissionFixed: comm.commissionFixed,
            avgPrepTimeMinutes,
            customAvgPrepTimeMinutes,
            dishAvgPrepTimeMinutes,
            isOpenNow,
            locationIsDefault: (0, catalog_types_1.isDefaultPickup)(row.pickupLat, row.pickupLng),
            email: user?.email ?? null,
            phone: user?.phone ?? null,
            mustChangePassword: user?.mustChangePassword ?? false,
            ratingAvg,
            ratingCount,
        };
    }
    async requireVendor(userId) {
        const vendor = await this.getVendorByUserId(userId);
        if (!vendor)
            throw new common_1.NotFoundException('Vendor profile not set up yet');
        return vendor;
    }
    async upsertVendorProfile(userId, dto) {
        const existing = await this.getVendorByUserId(userId);
        const { pickupLat, pickupLng } = dto;
        if (existing) {
            const movePickup = pickupLat !== undefined && pickupLng !== undefined && !(0, catalog_types_1.isDefaultPickup)(pickupLat, pickupLng);
            const [updated] = await this.db
                .update(schema_1.vendors)
                .set({
                businessName: dto.businessName,
                ownerName: dto.ownerName,
                type: dto.type,
                ...(dto.shopAddress !== undefined ? { shopAddress: dto.shopAddress } : {}),
                ...(dto.gstNumber !== undefined ? { gstNumber: dto.gstNumber } : {}),
                ...(dto.aadhaarNumber !== undefined ? { aadhaarNumber: dto.aadhaarNumber } : {}),
                ...(dto.bankAccount !== undefined ? { bankAccount: dto.bankAccount } : {}),
                ...(dto.bankIfsc !== undefined ? { bankIfsc: dto.bankIfsc } : {}),
                ...(dto.upiId !== undefined ? { upiId: dto.upiId } : {}),
                ...(movePickup ? { pickupLat, pickupLng } : {}),
                ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
                ...(dto.businessType !== undefined ? { businessType: dto.businessType } : {}),
                ...(dto.avgPrepTimeMinutes !== undefined ? { avgPrepTimeMinutes: dto.avgPrepTimeMinutes } : {}),
            })
                .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, existing.id))
                .returning();
            if (dto.imageUrl !== undefined && existing.imageUrl && existing.imageUrl !== dto.imageUrl) {
                await this.uploads?.deleteMedia(existing.imageUrl);
            }
            if (dto.imageUrl) {
                await this.db.update(schema_1.restaurants).set({ imageUrl: dto.imageUrl }).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, existing.id));
            }
            return updated;
        }
        if (pickupLat === undefined || pickupLng === undefined) {
            throw new common_1.BadRequestException('Store location (pickupLat and pickupLng) is required');
        }
        const [created] = await this.db
            .insert(schema_1.vendors)
            .values({
            userId,
            businessName: dto.businessName,
            ownerName: dto.ownerName,
            type: dto.type,
            shopAddress: dto.shopAddress ?? null,
            gstNumber: dto.gstNumber ?? null,
            aadhaarNumber: dto.aadhaarNumber ?? null,
            bankAccount: dto.bankAccount ?? null,
            bankIfsc: dto.bankIfsc ?? null,
            upiId: dto.upiId ?? null,
            pickupLat,
            pickupLng,
            radiusKm: catalog_types_1.DEFAULT_VENDOR_RADIUS_KM,
            imageUrl: dto.imageUrl ?? null,
            businessType: dto.businessType ?? (dto.type === 'restaurant' ? 'restaurant' : 'grocery'),
        })
            .returning();
        if (dto.imageUrl) {
            await this.db.update(schema_1.restaurants).set({ imageUrl: dto.imageUrl }).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, created.id));
        }
        return created;
    }
    async updateBusinessHours(userId, dto) {
        const vendor = await this.requireVendor(userId);
        return this.updateBusinessHoursForVendorId(vendor.id, dto);
    }
    async updateBusinessHoursForVendorId(vendorId, dto) {
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendorId)).limit(1);
        if (!vendor)
            throw new common_1.NotFoundException('Vendor not found');
        const updateData = {
            isOpen: dto.isOpen,
        };
        if (dto.schedule !== undefined) {
            updateData.businessHours = dto.schedule;
            if (dto.schedule.length > 0) {
                const inWindow = (0, catalog_types_1.isWithinSchedule)(dto.schedule);
                updateData.scheduleState = inWindow;
                updateData.isOpen = dto.isOpen && inWindow;
            }
            else {
                updateData.businessHours = null;
                updateData.scheduleState = null;
            }
        }
        const [updated] = await this.db
            .update(schema_1.vendors)
            .set(updateData)
            .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendor.id))
            .returning();
        await this.db
            .update(schema_1.restaurants)
            .set({ isOpen: updated.isOpen })
            .where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, vendor.id));
        return {
            ...updated,
            isOpenNow: (0, catalog_types_1.isVendorOpenNow)(updated),
        };
    }
    async updateVendorAvgPrepTime(userId, avgPrepTimeMinutes) {
        const vendor = await this.requireVendor(userId);
        const [updated] = await this.db
            .update(schema_1.vendors)
            .set({ avgPrepTimeMinutes })
            .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendor.id))
            .returning();
        const [rest] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, vendor.id)).limit(1);
        const dishAvgMap = rest ? await this.computeDishAvgPrepTimeMap([rest.id]) : new Map();
        const dishAvgPrepTimeMinutes = rest ? (dishAvgMap.get(rest.id) ?? null) : null;
        return {
            ...updated,
            avgPrepTimeMinutes: updated.avgPrepTimeMinutes ?? dishAvgPrepTimeMinutes,
            customAvgPrepTimeMinutes: updated.avgPrepTimeMinutes ?? null,
            dishAvgPrepTimeMinutes,
            isOpenNow: (0, catalog_types_1.isVendorOpenNow)(updated),
        };
    }
    async updateVendorLocation(userId, dto) {
        const vendor = await this.requireVendor(userId);
        if (dto.pickupLat === 0 && dto.pickupLng === 0) {
            throw new common_1.BadRequestException('Could not read a valid location. Please try again.');
        }
        const [updated] = await this.db
            .update(schema_1.vendors)
            .set({ pickupLat: dto.pickupLat, pickupLng: dto.pickupLng })
            .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendor.id))
            .returning();
        return { ...updated, isOpenNow: (0, catalog_types_1.isVendorOpenNow)(updated) };
    }
    async deleteVendorAccount(userId) {
        const vendor = await this.requireVendor(userId);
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
        await this.db.delete(schema_1.kycDocuments).where((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, userId));
        await this.db.update(schema_1.vendors).set({ isOpen: false }).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendor.id));
        if (restaurant) {
            await this.db.update(schema_1.restaurants).set({ isOpen: false }).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, restaurant.id));
        }
        await this.db
            .update(schema_1.users)
            .set({ status: 'suspended', phone: null, email: null, name: null })
            .where((0, drizzle_orm_1.eq)(schema_1.users.id, userId));
        await this.db
            .update(schema_1.authTokens)
            .set({ revokedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.authTokens.userId, userId));
        return { success: true, message: 'Vendor account deleted successfully.' };
    }
    async listVendorsBasic() {
        const rows = await this.db
            .select({
            id: schema_1.vendors.id,
            businessName: schema_1.vendors.businessName,
            type: schema_1.vendors.type,
            phone: schema_1.users.phone,
        })
            .from(schema_1.vendors)
            .leftJoin(schema_1.users, (0, drizzle_orm_1.eq)(schema_1.vendors.userId, schema_1.users.id));
        return rows.map((v) => ({ id: v.id, businessName: v.businessName, type: v.type, phone: v.phone || '' }));
    }
    async listRestaurantsBasic() {
        const rows = await this.db
            .select({
            id: schema_1.restaurants.id,
            name: schema_1.restaurants.name,
            vendorId: schema_1.restaurants.vendorId,
            phone: schema_1.users.phone,
        })
            .from(schema_1.restaurants)
            .leftJoin(schema_1.vendors, (0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, schema_1.vendors.id))
            .leftJoin(schema_1.users, (0, drizzle_orm_1.eq)(schema_1.vendors.userId, schema_1.users.id));
        return rows.map((r) => ({ id: r.id, name: r.name, vendorId: r.vendorId, phone: r.phone || '' }));
    }
    async listMenuItemsBasic() {
        const rows = await this.db.select().from(schema_1.menuItems);
        return rows.map((i) => ({ id: i.id, name: i.name }));
    }
    listCategoriesFlat() {
        return this.db.select().from(schema_1.categories);
    }
    async listCustomerCategories() {
        const all = await this.listCategoriesFlat();
        return all.filter((c) => c.ownerVendorId === null || c.templateCategoryId === null);
    }
    async listCategoriesTree() {
        const all = (await this.listCategoriesFlat()).filter((c) => c.ownerVendorId === null);
        const laojiProducts = await this.db
            .select({ categoryId: schema_1.products.categoryId })
            .from(schema_1.products)
            .where((0, drizzle_orm_1.isNull)(schema_1.products.ownerVendorId));
        const countByCategory = new Map();
        for (const p of laojiProducts) {
            countByCategory.set(p.categoryId, (countByCategory.get(p.categoryId) ?? 0) + 1);
        }
        const byId = new Map(all.map((c) => [c.id, c]));
        const roots = all.filter((c) => !c.parentId || !byId.has(c.parentId));
        return roots.map((root) => ({
            id: root.id,
            name: root.name,
            imageUrl: root.imageUrl,
            businessType: (0, catalog_types_1.categoryBusinessType)(root, byId),
            subcategories: all
                .filter((c) => c.parentId === root.id)
                .map((sub) => ({
                id: sub.id,
                name: sub.name,
                imageUrl: sub.imageUrl,
                parentId: sub.parentId,
                businessType: (0, catalog_types_1.categoryBusinessType)(sub, byId),
                productCount: countByCategory.get(sub.id) ?? 0,
            })),
        }));
    }
    async createCategory(dto) {
        const parentId = dto.parentId && typeof dto.parentId === 'string' && dto.parentId !== 'none' && dto.parentId.trim() !== ''
            ? dto.parentId.trim()
            : null;
        let businessType = dto.businessType;
        if (!businessType && parentId) {
            const [parent] = await this.db.select().from(schema_1.categories).where((0, drizzle_orm_1.eq)(schema_1.categories.id, parentId)).limit(1);
            if (parent) {
                const { byId } = await this.categoryIndex();
                businessType = (0, catalog_types_1.categoryBusinessType)(parent, byId);
            }
        }
        const [row] = await this.db
            .insert(schema_1.categories)
            .values({
            name: dto.name.trim(),
            parentId,
            imageUrl: dto.imageUrl?.trim() || null,
            ...(businessType ? { businessType } : {}),
        })
            .returning();
        return row;
    }
    async updateCategory(id, dto) {
        const [existing] = await this.db.select().from(schema_1.categories).where((0, drizzle_orm_1.eq)(schema_1.categories.id, id)).limit(1);
        if (!existing)
            throw new common_1.NotFoundException('Category not found');
        const updateData = {};
        if (dto.name !== undefined)
            updateData.name = dto.name.trim();
        if (dto.imageUrl !== undefined) {
            updateData.imageUrl = dto.imageUrl?.trim() || null;
            if (existing.imageUrl && existing.imageUrl !== updateData.imageUrl) {
                await this.uploads?.deleteMedia(existing.imageUrl);
            }
        }
        if (dto.parentId !== undefined) {
            const parentId = dto.parentId && typeof dto.parentId === 'string' && dto.parentId !== 'none' && dto.parentId.trim() !== ''
                ? dto.parentId.trim()
                : null;
            updateData.parentId = parentId;
            if (parentId) {
                const { byId } = await this.categoryIndex();
                const parent = byId.get(parentId);
                if (parent) {
                    updateData.businessType = (0, catalog_types_1.categoryBusinessType)(parent, byId);
                }
            }
        }
        if (dto.businessType !== undefined)
            updateData.businessType = dto.businessType || null;
        const [row] = await this.db.update(schema_1.categories).set(updateData).where((0, drizzle_orm_1.eq)(schema_1.categories.id, id)).returning();
        if (!row)
            throw new common_1.NotFoundException('Category not found');
        return row;
    }
    async deleteCategory(id) {
        const [cat] = await this.db
            .select()
            .from(schema_1.categories)
            .where((0, drizzle_orm_1.eq)(schema_1.categories.id, id))
            .limit(1);
        if (!cat)
            throw new common_1.NotFoundException('Category not found');
        if (cat.ownerVendorId !== null) {
            throw new common_1.ForbiddenException(`"${cat.name}" is a store's own category; that store manages it.`);
        }
        const subcats = await this.db
            .select()
            .from(schema_1.categories)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.categories.parentId, id), (0, drizzle_orm_1.isNull)(schema_1.categories.ownerVendorId)));
        const allCatIds = [id, ...subcats.map((s) => s.id)];
        const allProducts = await this.db
            .select()
            .from(schema_1.products)
            .where((0, drizzle_orm_1.inArray)(schema_1.products.categoryId, allCatIds));
        if (allProducts.length > 0) {
            const prodIds = allProducts.map((p) => p.id);
            const [orderItem] = await this.db
                .select({ id: schema_1.groceryOrderItems.id, productId: schema_1.groceryOrderItems.productId })
                .from(schema_1.groceryOrderItems)
                .where((0, drizzle_orm_1.inArray)(schema_1.groceryOrderItems.productId, prodIds))
                .limit(1);
            if (orderItem) {
                const linkedProd = allProducts.find((p) => p.id === orderItem.productId);
                throw new common_1.ConflictException(`Cannot delete category "${cat.name}" because product "${linkedProd?.name ?? orderItem.productId}" is linked to existing customer orders. Please set products to inactive instead.`);
            }
            await this.db
                .update(schema_1.productSuggestions)
                .set({ productId: null })
                .where((0, drizzle_orm_1.inArray)(schema_1.productSuggestions.productId, prodIds));
            await this.db
                .update(schema_1.products)
                .set({ templateProductId: null })
                .where((0, drizzle_orm_1.inArray)(schema_1.products.templateProductId, prodIds));
            await this.db
                .update(schema_1.vendorDiscounts)
                .set({ productId: null })
                .where((0, drizzle_orm_1.inArray)(schema_1.vendorDiscounts.productId, prodIds));
            await this.db
                .delete(schema_1.vendorProducts)
                .where((0, drizzle_orm_1.inArray)(schema_1.vendorProducts.productId, prodIds));
            await this.db
                .delete(schema_1.products)
                .where((0, drizzle_orm_1.inArray)(schema_1.products.id, prodIds));
            for (const p of allProducts) {
                await this.uploads?.deleteMedia(p.imageUrl);
            }
        }
        await this.detachStoresFromCategories([cat, ...subcats]);
        await this.db
            .update(schema_1.categorySuggestions)
            .set({ categoryId: null })
            .where((0, drizzle_orm_1.inArray)(schema_1.categorySuggestions.categoryId, allCatIds));
        const suggestionsToDelete = await this.db
            .select({ imageUrl: schema_1.productSuggestions.imageUrl })
            .from(schema_1.productSuggestions)
            .where((0, drizzle_orm_1.inArray)(schema_1.productSuggestions.categoryId, allCatIds));
        await this.db
            .delete(schema_1.productSuggestions)
            .where((0, drizzle_orm_1.inArray)(schema_1.productSuggestions.categoryId, allCatIds));
        for (const sugg of suggestionsToDelete) {
            if (sugg.imageUrl) {
                await this.uploads?.deleteMedia(sugg.imageUrl);
            }
        }
        if (subcats.length > 0) {
            await this.db
                .delete(schema_1.categories)
                .where((0, drizzle_orm_1.inArray)(schema_1.categories.id, subcats.map((s) => s.id)));
            for (const s of subcats) {
                await this.uploads?.deleteMedia(s.imageUrl);
            }
        }
        await this.db.delete(schema_1.categories).where((0, drizzle_orm_1.eq)(schema_1.categories.id, id));
        await this.uploads?.deleteMedia(cat.imageUrl);
        return {
            success: true,
            message: `Category "${cat.name}", ${subcats.length} subcategories, and ${allProducts.length} products deleted successfully.`,
        };
    }
    async detachStoresFromCategories(deleted) {
        const deletedIds = deleted.map((c) => c.id);
        const stranded = await this.db
            .selectDistinct({ vendorId: schema_1.products.ownerVendorId, categoryId: schema_1.products.categoryId })
            .from(schema_1.products)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.products.categoryId, deletedIds), (0, drizzle_orm_1.sql) `${schema_1.products.ownerVendorId} is not null`));
        if (stranded.length > 0) {
            const { byId } = await this.categoryIndex();
            for (const { vendorId, categoryId } of stranded) {
                const template = deleted.find((c) => c.id === categoryId);
                let [copy] = await this.db
                    .select()
                    .from(schema_1.categories)
                    .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.categories.ownerVendorId, vendorId), (0, drizzle_orm_1.eq)(schema_1.categories.templateCategoryId, categoryId)))
                    .limit(1);
                if (!copy) {
                    [copy] = await this.db
                        .insert(schema_1.categories)
                        .values({
                        name: template.name,
                        imageUrl: template.imageUrl,
                        parentId: template.parentId && !deletedIds.includes(template.parentId) ? template.parentId : null,
                        businessType: (0, catalog_types_1.categoryBusinessType)(template, byId),
                        ownerVendorId: vendorId,
                    })
                        .returning();
                }
                await this.db
                    .update(schema_1.products)
                    .set({ categoryId: copy.id })
                    .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.products.ownerVendorId, vendorId), (0, drizzle_orm_1.eq)(schema_1.products.categoryId, categoryId)));
            }
        }
        await this.db
            .update(schema_1.categories)
            .set({ parentId: null })
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.categories.parentId, deletedIds), (0, drizzle_orm_1.sql) `${schema_1.categories.ownerVendorId} is not null`));
    }
    listProducts(categoryId) {
        return this.db
            .select()
            .from(schema_1.products)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.products.status, 'active'), (0, drizzle_orm_1.isNull)(schema_1.products.ownerVendorId), categoryId ? (0, drizzle_orm_1.eq)(schema_1.products.categoryId, categoryId) : undefined));
    }
    async getProduct(id) {
        const [row] = await this.db.select().from(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, id)).limit(1);
        if (!row)
            throw new common_1.NotFoundException('Product not found');
        return row;
    }
    async createProduct(dto) {
        const [row] = await this.db.insert(schema_1.products).values(dto).returning();
        return row;
    }
    async updateProduct(id, dto) {
        const [existing] = await this.db.select().from(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, id)).limit(1);
        if (!existing)
            throw new common_1.NotFoundException('Product not found');
        const updateData = {
            ...dto,
            ...(dto.brand !== undefined ? { brand: dto.brand || null } : {}),
            ...(dto.description !== undefined ? { description: dto.description || null } : {}),
            ...(dto.size !== undefined ? { size: dto.size || null } : {}),
            ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl || null } : {}),
            ...(dto.mrp !== undefined ? { mrp: dto.mrp ?? null } : {}),
            ...(dto.wholesalePrice !== undefined ? { wholesalePrice: dto.wholesalePrice ?? null } : {}),
            ...(dto.sellingPrice !== undefined ? { sellingPrice: dto.sellingPrice ?? null } : {}),
        };
        if (dto.imageUrl !== undefined && existing.imageUrl && existing.imageUrl !== (dto.imageUrl || null)) {
            await this.uploads?.deleteMedia(existing.imageUrl);
        }
        const [row] = await this.db.update(schema_1.products).set(updateData).where((0, drizzle_orm_1.eq)(schema_1.products.id, id)).returning();
        if (!row)
            throw new common_1.NotFoundException('Product not found');
        return row;
    }
    async deleteProduct(id) {
        const [prod] = await this.db
            .select()
            .from(schema_1.products)
            .where((0, drizzle_orm_1.eq)(schema_1.products.id, id))
            .limit(1);
        if (!prod)
            throw new common_1.NotFoundException('Product not found');
        const [orderItem] = await this.db
            .select({ id: schema_1.groceryOrderItems.id })
            .from(schema_1.groceryOrderItems)
            .where((0, drizzle_orm_1.eq)(schema_1.groceryOrderItems.productId, id))
            .limit(1);
        if (orderItem) {
            throw new common_1.ConflictException(`Cannot delete product "${prod.name}" because it is linked to existing customer orders. Please set its status to inactive instead.`);
        }
        await this.db
            .update(schema_1.productSuggestions)
            .set({ productId: null })
            .where((0, drizzle_orm_1.eq)(schema_1.productSuggestions.productId, id));
        const listings = await this.db.select().from(schema_1.vendorProducts).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, id));
        if (prod.ownerVendorId === null) {
            for (const listing of listings) {
                const copies = await this.ownCategoryCopies(listing.vendorId);
                const copy = await this.copyProductForStore(listing.vendorId, prod, {}, (0, catalog_ownership_1.shopCategoryId)(prod.categoryId, copies));
                await this.db.update(schema_1.vendorProducts).set({ productId: copy.id }).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, listing.id));
            }
        }
        else if (listings.length > 0) {
            await this.db.delete(schema_1.vendorProducts).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, id));
        }
        await this.db.delete(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, id));
        await this.uploads?.deleteMedia(prod.imageUrl);
        return { success: true, message: `Product "${prod.name}" deleted successfully.` };
    }
    async categoryIndex() {
        const all = await this.listCategoriesFlat();
        return { all, byId: new Map(all.map((c) => [c.id, c])) };
    }
    async ownCategoryCopies(vendorId) {
        const own = await this.db.select().from(schema_1.categories).where((0, drizzle_orm_1.eq)(schema_1.categories.ownerVendorId, vendorId));
        return (0, catalog_ownership_1.ownCopiesByTemplate)(own, vendorId);
    }
    async vendorCategories(vendor) {
        const { all, byId } = await this.categoryIndex();
        const copies = (0, catalog_ownership_1.ownCopiesByTemplate)(all, vendor.id);
        return {
            all,
            byId,
            copies,
            shopKey: (categoryId) => (0, catalog_ownership_1.shopCategoryId)(categoryId, copies),
            isTemplateFor: (c) => c.ownerVendorId === null && (0, catalog_types_1.isCategoryVisibleTo)((0, catalog_types_1.categoryBusinessType)(c, byId), vendor.businessType),
            usable: (categoryId) => {
                const c = byId.get(categoryId);
                if (!c || (c.ownerVendorId !== null && c.ownerVendorId !== vendor.id)) {
                    throw new common_1.NotFoundException('Category not found');
                }
                return (0, catalog_ownership_1.shopCategoryId)(c.id, copies);
            },
        };
    }
    async listVendorCategories(vendor) {
        const [scope, listed] = await Promise.all([
            this.vendorCategories(vendor),
            this.db
                .select({ categoryId: schema_1.products.categoryId })
                .from(schema_1.vendorProducts)
                .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
                .where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendor.id)),
        ]);
        const counts = new Map();
        for (const { categoryId } of listed) {
            const key = scope.shopKey(categoryId);
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        const parentIds = new Set(scope.all.map((c) => c.parentId));
        const view = (c, isOwn) => {
            const productCount = counts.get(c.id) ?? 0;
            return { ...c, isOwn, inShop: isOwn || productCount > 0, productCount };
        };
        const own = scope.all.filter((c) => c.ownerVendorId === vendor.id).map((c) => view(c, true));
        const laoji = scope.all
            .filter((c) => c.ownerVendorId === null &&
            !scope.copies.has(c.id) &&
            (counts.has(c.id) || (scope.isTemplateFor(c) && !parentIds.has(c.id))))
            .map((c) => view(c, false));
        return [...own, ...laoji].sort((a, b) => Number(b.inShop) - Number(a.inShop) || a.name.localeCompare(b.name));
    }
    async businessTypeRoot(businessType) {
        const rootName = catalog_types_1.BUSINESS_TYPE_ROOT_CATEGORY[businessType];
        if (!rootName) {
            throw new common_1.BadRequestException('Restaurants manage menu categories from the menu screen');
        }
        let [root] = await this.db
            .select()
            .from(schema_1.categories)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.isNull)(schema_1.categories.parentId), (0, drizzle_orm_1.isNull)(schema_1.categories.ownerVendorId), (0, drizzle_orm_1.eq)(schema_1.categories.businessType, businessType), (0, drizzle_orm_1.ilike)(schema_1.categories.name, rootName)))
            .limit(1);
        if (!root) {
            [root] = await this.db.insert(schema_1.categories).values({ name: rootName, businessType }).returning();
        }
        return root;
    }
    async createVendorCategory(vendor, dto) {
        if (!catalog_types_1.BUSINESS_TYPE_ROOT_CATEGORY[vendor.businessType]) {
            throw new common_1.BadRequestException('Restaurants manage menu categories from the menu screen');
        }
        const scope = await this.vendorCategories(vendor);
        let template;
        if (dto.templateCategoryId) {
            template = scope.byId.get(dto.templateCategoryId);
            if (!template || template.ownerVendorId !== null)
                throw new common_1.NotFoundException('Category not found');
            const copy = scope.copies.get(template.id);
            if (copy)
                return copy;
        }
        const name = (dto.name ?? template?.name ?? '').trim();
        if (!name)
            throw new common_1.BadRequestException('Category name is required');
        const existing = scope.all.find((c) => c.ownerVendorId === vendor.id && sameName(c.name, name));
        if (existing) {
            if (!template || existing.templateCategoryId === template.id)
                return existing;
            if (existing.templateCategoryId) {
                throw new common_1.ConflictException(`Your store already has a category named "${name}"`);
            }
            const [linked] = await this.db
                .update(schema_1.categories)
                .set({ templateCategoryId: template.id })
                .where((0, drizzle_orm_1.eq)(schema_1.categories.id, existing.id))
                .returning();
            await this.moveOwnProducts(vendor.id, template.id, linked.id);
            return linked;
        }
        if (!template) {
            const parentIds = new Set(scope.all.map((c) => c.parentId));
            template = scope.all.find((c) => scope.isTemplateFor(c) && !parentIds.has(c.id) && !scope.copies.has(c.id) && sameName(c.name, name));
        }
        const [created] = await this.db
            .insert(schema_1.categories)
            .values(template
            ? {
                name,
                parentId: template.parentId,
                imageUrl: template.imageUrl,
                businessType: (0, catalog_types_1.categoryBusinessType)(template, scope.byId),
                ownerVendorId: vendor.id,
                templateCategoryId: template.id,
            }
            : {
                name,
                parentId: (await this.businessTypeRoot(vendor.businessType)).id,
                businessType: vendor.businessType,
                ownerVendorId: vendor.id,
            })
            .returning();
        if (template)
            await this.moveOwnProducts(vendor.id, template.id, created.id);
        return created;
    }
    moveOwnProducts(vendorId, fromCategoryId, toCategoryId) {
        return this.db
            .update(schema_1.products)
            .set({ categoryId: toCategoryId })
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.products.ownerVendorId, vendorId), (0, drizzle_orm_1.eq)(schema_1.products.categoryId, fromCategoryId)));
    }
    async renameVendorCategory(vendor, id, name) {
        const scope = await this.vendorCategories(vendor);
        const category = scope.byId.get(id);
        if (!category || (category.ownerVendorId !== null && category.ownerVendorId !== vendor.id)) {
            throw new common_1.NotFoundException('Category not found');
        }
        const trimmed = name.trim();
        if (!trimmed)
            throw new common_1.BadRequestException('Category name is required');
        const target = category.ownerVendorId === null ? scope.copies.get(category.id) : category;
        if (!target)
            return this.createVendorCategory(vendor, { templateCategoryId: category.id, name: trimmed });
        const clash = scope.all.find((c) => c.ownerVendorId === vendor.id && c.id !== target.id && sameName(c.name, trimmed));
        if (clash)
            throw new common_1.ConflictException(`Your store already has a category named "${trimmed}"`);
        const [updated] = await this.db
            .update(schema_1.categories)
            .set({ name: trimmed })
            .where((0, drizzle_orm_1.eq)(schema_1.categories.id, target.id))
            .returning();
        return updated;
    }
    async deleteVendorCategory(vendor, id) {
        const scope = await this.vendorCategories(vendor);
        const category = scope.byId.get(id);
        if (!category || (category.ownerVendorId !== null && category.ownerVendorId !== vendor.id)) {
            throw new common_1.NotFoundException('Category not found');
        }
        if (category.ownerVendorId === null) {
            throw new common_1.ForbiddenException(`"${category.name}" is a Laoji category, so it can't be deleted. You can rename it for your store.`);
        }
        const listed = await this.db
            .select({ categoryId: schema_1.products.categoryId })
            .from(schema_1.vendorProducts)
            .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
            .where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendor.id));
        const count = listed.filter((l) => scope.shopKey(l.categoryId) === category.id).length;
        if (count > 0) {
            throw new common_1.ConflictException(`"${category.name}" still has ${count} ${count === 1 ? 'product' : 'products'}. Move ${count === 1 ? 'it' : 'them'} to another category or remove ${count === 1 ? 'it' : 'them'} from your store first.`);
        }
        const fallback = category.templateCategoryId ?? category.parentId ?? (await this.businessTypeRoot(vendor.businessType)).id;
        await this.db.update(schema_1.products).set({ categoryId: fallback }).where((0, drizzle_orm_1.eq)(schema_1.products.categoryId, category.id));
        await this.db.delete(schema_1.categories).where((0, drizzle_orm_1.eq)(schema_1.categories.id, category.id));
        if (category.imageUrl) {
            await this.uploads?.deleteMedia(category.imageUrl);
        }
        return { success: true, message: `Category "${category.name}" deleted.` };
    }
    async listVendorCatalogProducts(vendor, categoryId) {
        const scope = await this.vendorCategories(vendor);
        const filterCategory = categoryId ? scope.byId.get(categoryId) : undefined;
        const filterId = filterCategory?.ownerVendorId === vendor.id ? filterCategory.templateCategoryId : categoryId;
        if (categoryId && !filterId)
            return [];
        const [rows, listings] = await Promise.all([
            this.listProducts(filterId ?? undefined),
            this.db
                .select({
                id: schema_1.vendorProducts.id,
                productId: schema_1.vendorProducts.productId,
                templateProductId: schema_1.products.templateProductId,
            })
                .from(schema_1.vendorProducts)
                .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
                .where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendor.id)),
        ]);
        const listingIdByProduct = new Map();
        for (const l of listings) {
            listingIdByProduct.set(l.productId, l.id);
            if (l.templateProductId)
                listingIdByProduct.set(l.templateProductId, l.id);
        }
        return rows
            .filter((p) => {
            const category = scope.byId.get(p.categoryId);
            return category !== undefined && scope.isTemplateFor(category);
        })
            .map((p) => ({
            ...p,
            categoryName: scope.byId.get(p.categoryId)?.name ?? null,
            listingId: listingIdByProduct.get(p.id) ?? null,
        }));
    }
    async listVendorProducts(vendorId) {
        const [rows, copies, vendorComm] = await Promise.all([
            this.db
                .select({ vendorProduct: schema_1.vendorProducts, product: schema_1.products })
                .from(schema_1.vendorProducts)
                .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
                .where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendorId)),
            this.ownCategoryCopies(vendorId),
            this.resolveVendorCommission(vendorId),
        ]);
        const sizeRows = rows.map((r) => ({
            id: r.vendorProduct.id,
            productId: r.product.id,
            variantGroupId: r.product.variantGroupId,
            variantLabel: r.product.variantLabel,
            unit: r.product.unit,
            price: r.vendorProduct.price,
            stockQty: r.vendorProduct.stockQty,
            isAvailable: r.vendorProduct.isAvailable,
        }));
        return rows.map((r, i) => ({
            ...this.listingView(vendorId, r.vendorProduct, r.product, copies, vendorComm),
            sizes: this.grocerySizes ? this.grocerySizes.adminSizesFor(sizeRows[i], sizeRows) : [],
        }));
    }
    listingView(vendorId, listing, product, copies, vendorComm) {
        const hasFixedOverride = listing.commissionType === 'fixed' && listing.commissionFixed != null;
        const hasPctOverride = !hasFixedOverride && listing.commissionPct != null;
        return {
            ...listing,
            commissionPct: listing.commissionPct != null ? listing.commissionPct : vendorComm?.commissionPct,
            commissionType: hasFixedOverride
                ? 'fixed'
                : hasPctOverride
                    ? 'percentage'
                    : (vendorComm?.commissionType ?? 'percentage'),
            commissionFixed: hasFixedOverride
                ? listing.commissionFixed
                : !hasPctOverride && vendorComm?.commissionType === 'fixed'
                    ? vendorComm.commissionFixed
                    : null,
            product: { ...product, categoryId: (0, catalog_ownership_1.shopCategoryId)(product.categoryId, copies) },
            isOwnProduct: product.ownerVendorId === vendorId,
        };
    }
    async listingResponse(vendorId, listing, product) {
        const vendorComm = await this.resolveVendorCommission(vendorId);
        return this.listingView(vendorId, listing, product, await this.ownCategoryCopies(vendorId), vendorComm);
    }
    async assertListableBy(vendor, product) {
        if (product.ownerVendorId === vendor.id)
            return;
        if (product.ownerVendorId !== null)
            throw new common_1.ForbiddenException('This product belongs to another store');
        if (product.status !== 'active') {
            throw new common_1.BadRequestException(`"${product.name}" is no longer available in the catalog`);
        }
        const { byId } = await this.categoryIndex();
        const category = byId.get(product.categoryId);
        if (!category || !(0, catalog_types_1.isCategoryVisibleTo)((0, catalog_types_1.categoryBusinessType)(category, byId), vendor.businessType)) {
            throw new common_1.BadRequestException(`"${product.name}" is not in your store type's catalog`);
        }
    }
    async findListingOf(vendorId, product) {
        const [row] = await this.db
            .select({ listing: schema_1.vendorProducts })
            .from(schema_1.vendorProducts)
            .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendorId), (0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, product.id), (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.products.templateProductId, product.id), (0, drizzle_orm_1.eq)(schema_1.products.ownerVendorId, vendorId)))))
            .limit(1);
        return row?.listing;
    }
    async productForListing(vendor, product, input) {
        if (product.ownerVendorId !== null && product.ownerVendorId !== vendor.id) {
            throw new common_1.ForbiddenException('This product belongs to another store');
        }
        const scope = await this.vendorCategories(vendor);
        const details = {
            ...input,
            categoryId: input.categoryId !== undefined ? scope.usable(input.categoryId) : undefined,
            attributes: input.attributes !== undefined && vendor.businessType !== 'restaurant'
                ?
                    (0, product_forms_1.readProductAttributes)((0, product_forms_1.productFormFor)(vendor.businessType), { name: product.name, unit: product.unit, attributes: input.attributes }, { requireAll: false })
                : undefined,
        };
        const currentShopCategory = scope.shopKey(product.categoryId);
        const changes = (0, catalog_ownership_1.productDetailChanges)(product, details, (id) => id === currentShopCategory);
        if (Object.keys(changes).length === 0)
            return product;
        if (product.ownerVendorId === vendor.id) {
            if (changes.imageUrl !== undefined && product.imageUrl && product.imageUrl !== changes.imageUrl) {
                await this.uploads?.deleteMedia(product.imageUrl);
            }
            const [updated] = await this.db.update(schema_1.products).set(changes).where((0, drizzle_orm_1.eq)(schema_1.products.id, product.id)).returning();
            return updated;
        }
        return this.copyProductForStore(vendor.id, product, changes, currentShopCategory);
    }
    async copyProductForStore(vendorId, template, changes, categoryId) {
        const [copy] = await this.db
            .insert(schema_1.products)
            .values({
            categoryId,
            brand: template.brand,
            name: template.name,
            description: template.description,
            unit: template.unit,
            size: template.size,
            mrp: template.mrp,
            wholesalePrice: template.wholesalePrice,
            sellingPrice: template.sellingPrice,
            imageUrl: template.imageUrl,
            attributes: template.attributes,
            status: template.status,
            ...changes,
            ownerVendorId: vendorId,
            templateProductId: template.id,
        })
            .returning();
        return copy;
    }
    normalizeRestockEta(listing) {
        return listing.stockQty > 0 && listing.isAvailable ? null : listing.restockEta;
    }
    assertRestockEtaNotPast(restockEta) {
        if (restockEta && restockEta < (0, catalog_types_1.istDateString)()) {
            throw new common_1.BadRequestException('Restock date cannot be in the past');
        }
    }
    async upsertVendorProduct(vendor, dto) {
        const product = await this.getProduct(dto.productId);
        const existing = await this.findListingOf(vendor.id, product);
        if (existing)
            return this.updateVendorProduct(vendor, existing.id, dto);
        this.assertRestockEtaNotPast(dto.restockEta);
        await this.assertListableBy(vendor, product);
        const sizes = await this.vendorSizesToSave(vendor, dto.unit?.trim() || product.unit, dto.sizes);
        const listed = await this.productForListing(vendor, product, dto);
        const isAvailable = dto.isAvailable ?? true;
        const [created] = await this.db
            .insert(schema_1.vendorProducts)
            .values({
            vendorId: vendor.id,
            productId: listed.id,
            price: dto.price,
            wholesalePrice: dto.wholesalePrice !== undefined ? dto.wholesalePrice : listed.wholesalePrice,
            stockQty: dto.stockQty,
            isAvailable,
            offerTag: dto.offerTag || null,
            lowStockThreshold: dto.lowStockThreshold,
            restockEta: this.normalizeRestockEta({ stockQty: dto.stockQty, isAvailable, restockEta: dto.restockEta ?? null }),
            lastRestockedAt: dto.stockQty > 0 ? new Date() : null,
        })
            .returning();
        if (sizes)
            return this.saveVendorSizes(vendor.id, created.id, sizes);
        return this.listingResponse(vendor.id, created, listed);
    }
    async createVendorProduct(vendor, dto) {
        this.assertRestockEtaNotPast(dto.restockEta);
        const sizes = await this.vendorSizesToSave(vendor, dto.unit.trim(), dto.sizes);
        const scope = await this.vendorCategories(vendor);
        const categoryId = scope.usable(dto.categoryId);
        const attributes = dto.attributes === undefined
            ? null
            : (0, catalog_ownership_1.normalizeAttributes)((0, product_forms_1.readProductAttributes)((0, product_forms_1.productFormFor)(vendor.businessType), { ...dto, attributes: dto.attributes }));
        const product = await this.createProduct({
            categoryId,
            name: dto.name.trim(),
            brand: dto.brand?.trim() || undefined,
            unit: dto.unit.trim(),
            size: dto.size?.trim() || undefined,
            mrp: dto.mrp,
            wholesalePrice: dto.wholesalePrice,
            sellingPrice: dto.price,
            imageUrl: dto.imageUrl || undefined,
            description: dto.description?.trim() || undefined,
            attributes,
            ownerVendorId: vendor.id,
        });
        const isAvailable = dto.isAvailable ?? true;
        const [listing] = await this.db
            .insert(schema_1.vendorProducts)
            .values({
            vendorId: vendor.id,
            productId: product.id,
            price: dto.price,
            wholesalePrice: dto.wholesalePrice,
            stockQty: dto.stockQty,
            isAvailable,
            offerTag: dto.offerTag || null,
            lowStockThreshold: dto.lowStockThreshold,
            restockEta: this.normalizeRestockEta({ stockQty: dto.stockQty, isAvailable, restockEta: dto.restockEta ?? null }),
            lastRestockedAt: dto.stockQty > 0 ? new Date() : null,
        })
            .returning();
        if (sizes)
            return this.saveVendorSizes(vendor.id, listing.id, sizes);
        return this.listingResponse(vendor.id, listing, product);
    }
    async vendorSizesToSave(vendor, unit, sizes) {
        if (sizes === undefined || !this.grocerySizes || vendor.businessType === 'restaurant')
            return undefined;
        if (!(await this.grocerySizes.isEnabled()))
            return undefined;
        this.grocerySizes.assertValidLabels(unit, sizes);
        return sizes;
    }
    async saveVendorSizes(vendorId, listingId, sizes) {
        await this.grocerySizes.syncSizes(vendorId, listingId, sizes);
        const listing = await this.requireOwnVendorProduct(vendorId, listingId);
        return this.listingResponse(vendorId, listing, await this.getProduct(listing.productId));
    }
    async requireOwnVendorProduct(vendorId, id) {
        const [row] = await this.db.select().from(schema_1.vendorProducts).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, id)).limit(1);
        if (!row)
            throw new common_1.NotFoundException('Listing not found');
        if (row.vendorId !== vendorId)
            throw new common_1.ForbiddenException('Not your listing');
        return row;
    }
    async updateVendorProduct(vendor, id, dto) {
        const existing = await this.requireOwnVendorProduct(vendor.id, id);
        this.assertRestockEtaNotPast(dto.restockEta);
        const current = await this.getProduct(existing.productId);
        const sizes = await this.vendorSizesToSave(vendor, dto.unit?.trim() || current.unit, dto.sizes);
        const product = await this.productForListing(vendor, current, dto);
        const stockQty = dto.stockQty ?? existing.stockQty;
        const isAvailable = dto.isAvailable ?? existing.isAvailable;
        const restockEta = dto.restockEta !== undefined ? dto.restockEta : existing.restockEta;
        const [updated] = await this.db
            .update(schema_1.vendorProducts)
            .set({
            ...(product.id !== existing.productId ? { productId: product.id } : {}),
            ...(dto.price !== undefined ? { price: dto.price } : {}),
            ...(dto.wholesalePrice !== undefined ? { wholesalePrice: dto.wholesalePrice } : {}),
            stockQty,
            isAvailable,
            ...(dto.offerTag !== undefined ? { offerTag: dto.offerTag || null } : {}),
            ...(dto.lowStockThreshold !== undefined ? { lowStockThreshold: dto.lowStockThreshold } : {}),
            restockEta: this.normalizeRestockEta({ stockQty, isAvailable, restockEta }),
            ...(stockQty > existing.stockQty ? { lastRestockedAt: new Date() } : {}),
            updatedAt: new Date(),
        })
            .where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, id))
            .returning();
        if (sizes)
            return this.saveVendorSizes(vendor.id, id, sizes);
        return this.listingResponse(vendor.id, updated, product);
    }
    async restockVendorProduct(vendorId, id, qty) {
        await this.requireOwnVendorProduct(vendorId, id);
        const [updated] = await this.db
            .update(schema_1.vendorProducts)
            .set({
            stockQty: (0, drizzle_orm_1.sql) `${schema_1.vendorProducts.stockQty} + ${qty}`,
            isAvailable: true,
            restockEta: null,
            lastRestockedAt: new Date(),
            updatedAt: new Date(),
        })
            .where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, id))
            .returning();
        const product = await this.getProduct(updated.productId);
        return this.listingResponse(vendorId, updated, product);
    }
    async deleteVendorProduct(vendorId, id) {
        const row = await this.requireOwnVendorProduct(vendorId, id);
        await this.db.delete(schema_1.vendorProducts).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, id));
        const product = await this.getProduct(row.productId);
        if (product.ownerVendorId === vendorId) {
            const [orderItem] = await this.db
                .select({ id: schema_1.groceryOrderItems.id })
                .from(schema_1.groceryOrderItems)
                .where((0, drizzle_orm_1.eq)(schema_1.groceryOrderItems.productId, product.id))
                .limit(1);
            if (!orderItem) {
                await this.db.delete(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, product.id));
                if (product.imageUrl) {
                    await this.uploads?.deleteMedia(product.imageUrl);
                }
            }
            else if (product.variantGroupId) {
                await this.db
                    .update(schema_1.products)
                    .set({ variantGroupId: null, variantLabel: null })
                    .where((0, drizzle_orm_1.eq)(schema_1.products.id, product.id));
            }
        }
        return { success: true };
    }
    async createVendorCustomProduct(vendor, dto) {
        const scope = await this.vendorCategories(vendor);
        const stockQty = dto.stockQty ?? 0;
        const [product] = await this.db
            .insert(schema_1.products)
            .values({
            categoryId: scope.usable(dto.categoryId),
            brand: dto.brand || null,
            name: dto.name,
            description: dto.description || null,
            unit: dto.unit,
            size: dto.size || null,
            mrp: dto.mrp ?? null,
            imageUrl: dto.imageUrl || null,
            status: 'active',
            ownerVendorId: vendor.id,
        })
            .returning();
        const [listing] = await this.db
            .insert(schema_1.vendorProducts)
            .values({
            vendorId: vendor.id,
            productId: product.id,
            price: dto.price,
            stockQty,
            isAvailable: dto.isAvailable ?? true,
            lastRestockedAt: stockQty > 0 ? new Date() : null,
        })
            .returning();
        return this.listingResponse(vendor.id, listing, product);
    }
    async requireListingOfProduct(vendorId, productId) {
        const [listing] = await this.db
            .select()
            .from(schema_1.vendorProducts)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendorId), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, productId)))
            .limit(1);
        if (!listing)
            throw new common_1.NotFoundException('Product listing not found');
        return listing;
    }
    async updateVendorCustomProduct(vendor, productId, dto) {
        const listing = await this.requireListingOfProduct(vendor.id, productId);
        return this.updateVendorProduct(vendor, listing.id, dto);
    }
    async deleteVendorCustomProduct(vendorId, productId) {
        const listing = await this.requireListingOfProduct(vendorId, productId);
        return this.deleteVendorProduct(vendorId, listing.id);
    }
    async vendorsInRadius(lat, lng) {
        const allVendors = await this.db.select().from(schema_1.vendors);
        return allVendors.filter((v) => (v.showInApp !== false) && (0, catalog_types_1.haversineKm)(lat, lng, v.pickupLat, v.pickupLng) <= v.radiusKm);
    }
    async publicListProducts(lat, lng, categoryId) {
        const inRadius = await this.vendorsInRadius(lat, lng);
        const vendorIds = inRadius.map((v) => v.id);
        if (vendorIds.length === 0)
            return [];
        const { all, byId } = await this.categoryIndex();
        let categoryIds = undefined;
        if (categoryId) {
            const catIdSet = new Set([categoryId]);
            const addChildren = (pId) => {
                for (const c of all) {
                    if (c.parentId === pId && !catIdSet.has(c.id)) {
                        catIdSet.add(c.id);
                        addChildren(c.id);
                    }
                }
            };
            addChildren(categoryId);
            for (const c of all) {
                if (c.ownerVendorId !== null && c.templateCategoryId && catIdSet.has(c.templateCategoryId)) {
                    catIdSet.add(c.id);
                }
            }
            categoryIds = Array.from(catIdSet);
        }
        const rows = await this.db
            .select({ vendorProduct: schema_1.vendorProducts, product: schema_1.products })
            .from(schema_1.vendorProducts)
            .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.vendorProducts.vendorId, vendorIds), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.isAvailable, true), (0, drizzle_orm_1.eq)(schema_1.products.status, 'active'), categoryIds ? (0, drizzle_orm_1.inArray)(schema_1.products.categoryId, categoryIds) : undefined));
        return await this.aggregateByProduct(rows, byId);
    }
    async customerCategoryId(categoryId) {
        const { byId } = await this.categoryIndex();
        return (0, catalog_ownership_1.laojiCategoryId)(categoryId, byId);
    }
    async publicGetProduct(id, lat, lng) {
        const product = await this.getProduct(id);
        const { byId } = await this.categoryIndex();
        const inRadius = await this.vendorsInRadius(lat, lng);
        const vendorIds = inRadius.map((v) => v.id);
        const siblingIds = this.grocerySizes ? await this.grocerySizes.siblingProductIds(product) : [];
        const rows = vendorIds.length === 0
            ? []
            : await this.db
                .select({ vendorProduct: schema_1.vendorProducts, product: schema_1.products })
                .from(schema_1.vendorProducts)
                .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
                .where((0, drizzle_orm_1.and)(siblingIds.length ? (0, drizzle_orm_1.inArray)(schema_1.vendorProducts.productId, [id, ...siblingIds]) : (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, id), (0, drizzle_orm_1.inArray)(schema_1.vendorProducts.vendorId, vendorIds), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.isAvailable, true)));
        const aggregated = (await this.aggregateByProduct(rows, byId)).find((p) => p.id === id);
        return {
            ...product,
            categoryId: (0, catalog_ownership_1.laojiCategoryId)(product.categoryId, byId),
            price: aggregated?.price ?? null,
            mrp: aggregated?.mrp ?? product.mrp ?? null,
            offerTag: aggregated?.offerTag ?? null,
            inStock: aggregated?.inStock ?? false,
            restockEta: aggregated?.restockEta ?? null,
            sizes: aggregated && 'sizes' in aggregated ? aggregated.sizes : [],
        };
    }
    async aggregateByProduct(rows, categoriesById) {
        const today = (0, catalog_types_1.istDateString)();
        const vendorIds = Array.from(new Set(rows.map((r) => r.vendorProduct.vendorId)));
        const discountsByVendor = new Map();
        await Promise.all(vendorIds.map(async (vId) => {
            const d = await this.vendorDiscounts.getActiveDiscountsForVendor(vId);
            discountsByVendor.set(vId, d);
        }));
        const byProduct = new Map();
        for (const { vendorProduct, product } of rows) {
            const vDiscounts = discountsByVendor.get(vendorProduct.vendorId) || [];
            const disc = this.vendorDiscounts.calculateItemDiscount(vendorProduct.price, vDiscounts, { productId: product.id });
            const inStock = vendorProduct.stockQty > 0;
            const eta = !inStock && vendorProduct.restockEta && vendorProduct.restockEta >= today ? vendorProduct.restockEta : null;
            const current = byProduct.get(product.id);
            if (!current) {
                byProduct.set(product.id, {
                    product,
                    price: disc.price,
                    originalPrice: disc.originalPrice,
                    mrp: product.mrp || (disc.discountApplied ? disc.originalPrice : null),
                    offerTag: disc.discountLabel || product.attributes?.offerTag || null,
                    inStock,
                    restockEta: eta,
                });
                continue;
            }
            current.inStock ||= inStock;
            if (eta && (!current.restockEta || eta < current.restockEta))
                current.restockEta = eta;
        }
        const aggregated = [...byProduct.values()].map(({ product, price, mrp, offerTag, inStock, restockEta }) => ({
            ...product,
            categoryId: (0, catalog_ownership_1.laojiCategoryId)(product.categoryId, categoriesById),
            price,
            mrp: mrp || product.mrp,
            offerTag: offerTag || null,
            inStock,
            restockEta: inStock ? null : restockEta,
        }));
        return this.grocerySizes ? this.grocerySizes.withPublicSizes(aggregated) : aggregated;
    }
    async publicListRestaurants(lat, lng) {
        const allVendors = await this.db.select().from(schema_1.vendors);
        const distanceKm = new Map(allVendors.map((v) => [v.id, (0, catalog_types_1.haversineKm)(lat, lng, v.pickupLat, v.pickupLng)]));
        const nearbyVendors = allVendors.filter((v) => (v.showInApp !== false) && distanceKm.get(v.id) <= v.radiusKm);
        if (nearbyVendors.length === 0)
            return [];
        const vendorMap = new Map(nearbyVendors.map((v) => [v.id, v]));
        const vendorIds = nearbyVendors.map((v) => v.id);
        let rows = await this.db
            .select()
            .from(schema_1.restaurants)
            .where((0, drizzle_orm_1.inArray)(schema_1.restaurants.vendorId, vendorIds));
        const existingVendorIds = new Set(rows.map((r) => r.vendorId));
        for (const v of nearbyVendors) {
            if (!existingVendorIds.has(v.id)) {
                try {
                    const [newRest] = await this.db
                        .insert(schema_1.restaurants)
                        .values({
                        vendorId: v.id,
                        name: v.businessName,
                        imageUrl: v.imageUrl,
                    })
                        .returning();
                    if (newRest)
                        rows.push(newRest);
                }
                catch {
                }
            }
        }
        const restIds = rows.map((r) => r.id);
        const ratingsMap = new Map();
        if (restIds.length > 0) {
            const aggRows = await this.db
                .select({
                restaurantId: schema_1.foodOrderRatings.restaurantId,
                count: (0, drizzle_orm_1.sql) `count(*)::int`,
                avg: (0, drizzle_orm_1.sql) `coalesce(avg(${schema_1.foodOrderRatings.rating}), 0)::float`,
            })
                .from(schema_1.foodOrderRatings)
                .where((0, drizzle_orm_1.inArray)(schema_1.foodOrderRatings.restaurantId, restIds))
                .groupBy(schema_1.foodOrderRatings.restaurantId);
            for (const agg of aggRows) {
                ratingsMap.set(agg.restaurantId, {
                    count: Number(agg.count),
                    avg: Math.round(Number(agg.avg) * 10) / 10,
                });
            }
        }
        const dietMap = new Map();
        if (restIds.length > 0) {
            const dietRows = await this.db
                .selectDistinct({ restaurantId: schema_1.menuCategories.restaurantId, isVeg: schema_1.menuItems.isVeg })
                .from(schema_1.menuItems)
                .innerJoin(schema_1.menuCategories, (0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, schema_1.menuCategories.id))
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.menuCategories.restaurantId, restIds), (0, drizzle_orm_1.eq)(schema_1.menuItems.isAvailable, true)));
            for (const d of dietRows) {
                const cur = dietMap.get(d.restaurantId) ?? { hasVeg: false, hasNonVeg: false };
                if (d.isVeg)
                    cur.hasVeg = true;
                else
                    cur.hasNonVeg = true;
                dietMap.set(d.restaurantId, cur);
            }
        }
        const dishAvgPrepMap = await this.computeDishAvgPrepTimeMap(restIds);
        return rows
            .map((r) => {
            const v = vendorMap.get(r.vendorId);
            const openNow = (v?.isOpen ?? false) && (v ? (0, catalog_types_1.isVendorOpenNow)(v) : false);
            const diet = dietMap.get(r.id) ?? { hasVeg: false, hasNonVeg: false };
            const agg = ratingsMap.get(r.id);
            const dynamicRating = agg && agg.count > 0 ? agg.avg : 0;
            const dynamicCount = agg ? agg.count : 0;
            const avgPrepTimeMinutes = v?.avgPrepTimeMinutes ?? dishAvgPrepMap.get(r.id) ?? null;
            return {
                ...r,
                mealTimings: (0, meal_slots_1.mealTimingsView)(r.mealTimings),
                imageUrl: r.imageUrl || v?.imageUrl || null,
                ratingAvg: dynamicRating,
                ratingCount: dynamicCount,
                isOpen: openNow,
                hasVeg: diet.hasVeg,
                hasNonVeg: diet.hasNonVeg,
                avgPrepTimeMinutes,
                businessHours: v?.businessHours ?? null,
                type: v?.type || 'restaurant',
                displayOrder: v?.displayOrder ?? 0,
                distanceKm: (0, catalog_types_1.roundKm)(distanceKm.get(r.vendorId)),
            };
        })
            .sort((a, b) => {
            const orderA = vendorMap.get(a.vendorId)?.displayOrder ?? 9999;
            const orderB = vendorMap.get(b.vendorId)?.displayOrder ?? 9999;
            if (orderA !== orderB)
                return orderA - orderB;
            return Number(b.isOpen) - Number(a.isOpen) || a.distanceKm - b.distanceKm;
        });
    }
    async publicGetRestaurant(id, near) {
        let [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, id)).limit(1);
        if (!restaurant) {
            [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, id)).limit(1);
        }
        if (!restaurant)
            throw new common_1.NotFoundException('Restaurant not found');
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, restaurant.vendorId)).limit(1);
        if (!vendor || vendor.showInApp === false) {
            throw new common_1.NotFoundException('Store is currently not available');
        }
        const openNow = (vendor?.isOpen ?? false) && (vendor ? (0, catalog_types_1.isVendorOpenNow)(vendor) : false);
        const distanceKm = near && vendor ? (0, catalog_types_1.haversineKm)(near.lat, near.lng, vendor.pickupLat, vendor.pickupLng) : null;
        const timings = (0, meal_slots_1.effectiveMealTimings)(restaurant.mealTimings);
        const now = new Date();
        const [ratingsAgg] = await this.db
            .select({
            count: (0, drizzle_orm_1.sql) `count(*)::int`,
            avg: (0, drizzle_orm_1.sql) `coalesce(avg(${schema_1.foodOrderRatings.rating}), 0)::float`,
        })
            .from(schema_1.foodOrderRatings)
            .where((0, drizzle_orm_1.eq)(schema_1.foodOrderRatings.restaurantId, restaurant.id));
        const dynamicRating = ratingsAgg && Number(ratingsAgg.count) > 0
            ? Math.round(Number(ratingsAgg.avg) * 10) / 10
            : 0;
        const dynamicCount = ratingsAgg ? Number(ratingsAgg.count) : 0;
        const cats = await this.db
            .select()
            .from(schema_1.menuCategories)
            .where((0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id));
        const items = cats.length
            ? await this.db
                .select()
                .from(schema_1.menuItems)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.menuItems.menuCategoryId, cats.map((c) => c.id)), (0, drizzle_orm_1.eq)(schema_1.menuItems.isAvailable, true)))
            : [];
        const itemIds = items.map((i) => i.id);
        const addons = itemIds.length
            ? await this.db.select().from(schema_1.menuItemAddons).where((0, drizzle_orm_1.inArray)(schema_1.menuItemAddons.menuItemId, itemIds))
            : [];
        const variants = itemIds.length
            ? await this.db.select().from(schema_1.menuItemVariants).where((0, drizzle_orm_1.inArray)(schema_1.menuItemVariants.menuItemId, itemIds))
            : [];
        if (cats.length === 0 && vendor) {
            const vProds = await this.db
                .select({
                vp: schema_1.vendorProducts,
                p: schema_1.products,
                c: schema_1.categories,
            })
                .from(schema_1.vendorProducts)
                .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
                .innerJoin(schema_1.categories, (0, drizzle_orm_1.eq)(schema_1.products.categoryId, schema_1.categories.id))
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendor.id), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.isAvailable, true), (0, drizzle_orm_1.gt)(schema_1.vendorProducts.stockQty, 0), (0, drizzle_orm_1.eq)(schema_1.products.status, 'active')));
            if (vProds.length > 0) {
                const vendorDiscounts = await this.vendorDiscounts.getActiveDiscountsForVendor(vendor.id);
                const catMap = new Map();
                for (const row of vProds) {
                    const cId = row.c.id;
                    if (!catMap.has(cId)) {
                        catMap.set(cId, {
                            id: cId,
                            name: row.c.name,
                            items: [],
                        });
                    }
                    const disc = this.vendorDiscounts.calculateItemDiscount(row.vp.price, vendorDiscounts, { productId: row.p.id });
                    catMap.get(cId).items.push({
                        id: row.p.id,
                        menuCategoryId: cId,
                        name: row.p.name,
                        description: row.p.description,
                        price: disc.price,
                        originalPrice: disc.originalPrice,
                        mrp: row.p.mrp || (disc.discountApplied ? disc.originalPrice : null),
                        offerTag: disc.discountLabel,
                        imageUrl: row.p.imageUrl,
                        isVeg: true,
                        isAvailable: row.vp.isAvailable,
                        addons: [],
                        variants: [],
                    });
                }
                return {
                    ...restaurant,
                    imageUrl: restaurant.imageUrl || vendor?.imageUrl || null,
                    ratingAvg: dynamicRating,
                    ratingCount: dynamicCount,
                    isOpen: openNow,
                    avgPrepTimeMinutes: vendor?.avgPrepTimeMinutes ?? null,
                    businessHours: vendor?.businessHours ?? null,
                    menuCategories: Array.from(catMap.values()),
                };
            }
        }
        const vendorDiscounts = vendor ? await this.vendorDiscounts.getActiveDiscountsForVendor(vendor.id) : [];
        const dishAvgPrepMap = await this.computeDishAvgPrepTimeMap([restaurant.id]);
        const avgPrepTimeMinutes = vendor?.avgPrepTimeMinutes ?? dishAvgPrepMap.get(restaurant.id) ?? null;
        return {
            ...restaurant,
            mealTimings: (0, meal_slots_1.mealTimingsView)(restaurant.mealTimings),
            imageUrl: restaurant.imageUrl || vendor?.imageUrl || null,
            ratingAvg: dynamicRating,
            ratingCount: dynamicCount,
            isOpen: openNow,
            avgPrepTimeMinutes,
            businessHours: vendor?.businessHours ?? null,
            ...(distanceKm !== null && vendor
                ? { distanceKm: (0, catalog_types_1.roundKm)(distanceKm), deliversToYou: distanceKm <= vendor.radiusKm }
                : {}),
            menuCategories: cats
                .map((cat) => ({
                ...cat,
                items: items
                    .filter((i) => i.menuCategoryId === cat.id)
                    .map((item) => {
                    const servedNow = (0, meal_slots_1.isServedNow)(item.mealSlots, timings, now);
                    const disc = this.vendorDiscounts.calculateItemDiscount(item.price, vendorDiscounts, { menuItemId: item.id });
                    return {
                        ...item,
                        price: disc.price,
                        originalPrice: disc.originalPrice,
                        mrp: disc.discountApplied ? disc.originalPrice : null,
                        offerTag: disc.discountLabel,
                        mealSlots: item.mealSlots ?? [],
                        servedNow,
                        isAvailable: item.isAvailable && servedNow,
                        addons: addons.filter((a) => a.menuItemId === item.id),
                        variants: variants.filter((v) => v.menuItemId === item.id),
                    };
                }),
            }))
                .filter((cat) => cat.items.length > 0),
        };
    }
    async publicMealsUnder99(lat, lng, page = 1, limit = 6) {
        const MAX_SECTION_ITEMS = 30;
        const MAX_PER_VENDOR = 3;
        if (page > 5 || (page - 1) * limit >= MAX_SECTION_ITEMS) {
            return {
                items: [],
                page,
                limit,
                total: MAX_SECTION_ITEMS,
                hasMore: false,
            };
        }
        const inRadius = await this.vendorsInRadius(lat, lng);
        if (inRadius.length === 0) {
            return { items: [], page, limit, total: 0, hasMore: false };
        }
        const restaurantVendorIds = inRadius.filter((v) => v.type !== 'grocery').map((v) => v.id);
        if (restaurantVendorIds.length === 0) {
            return { items: [], page, limit, total: 0, hasMore: false };
        }
        const restRows = await this.db
            .select()
            .from(schema_1.restaurants)
            .where((0, drizzle_orm_1.inArray)(schema_1.restaurants.vendorId, restaurantVendorIds));
        if (restRows.length === 0) {
            return { items: [], page, limit, total: 0, hasMore: false };
        }
        const restIds = restRows.map((r) => r.id);
        const catRows = await this.db
            .select()
            .from(schema_1.menuCategories)
            .where((0, drizzle_orm_1.inArray)(schema_1.menuCategories.restaurantId, restIds));
        if (catRows.length === 0) {
            return { items: [], page, limit, total: 0, hasMore: false };
        }
        const catIds = catRows.map((c) => c.id);
        const itemRows = await this.db
            .select()
            .from(schema_1.menuItems)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.menuItems.menuCategoryId, catIds), (0, drizzle_orm_1.eq)(schema_1.menuItems.isAvailable, true), (0, drizzle_orm_1.lte)(schema_1.menuItems.price, 99), (0, drizzle_orm_1.gt)(schema_1.menuItems.price, 0)));
        if (itemRows.length === 0) {
            return { items: [], page, limit, total: 0, hasMore: false };
        }
        const itemIds = itemRows.map((i) => i.id);
        const salesRows = await this.db
            .select({
            menuItemId: schema_1.foodOrderItems.menuItemId,
            soldQty: (0, drizzle_orm_1.sql) `COALESCE(SUM(${schema_1.foodOrderItems.qty}), 0)::int`,
        })
            .from(schema_1.foodOrderItems)
            .innerJoin(schema_1.foodOrders, (0, drizzle_orm_1.eq)(schema_1.foodOrderItems.foodOrderId, schema_1.foodOrders.id))
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.foodOrderItems.menuItemId, itemIds), (0, drizzle_orm_1.ne)(schema_1.foodOrders.status, 'cancelled')))
            .groupBy(schema_1.foodOrderItems.menuItemId);
        const salesMap = new Map(salesRows.map((s) => [s.menuItemId, Number(s.soldQty)]));
        const [addons, variants] = await Promise.all([
            itemIds.length
                ? this.db.select({ menuItemId: schema_1.menuItemAddons.menuItemId }).from(schema_1.menuItemAddons).where((0, drizzle_orm_1.inArray)(schema_1.menuItemAddons.menuItemId, itemIds))
                : [],
            itemIds.length
                ? this.db.select({ menuItemId: schema_1.menuItemVariants.menuItemId }).from(schema_1.menuItemVariants).where((0, drizzle_orm_1.inArray)(schema_1.menuItemVariants.menuItemId, itemIds))
                : [],
        ]);
        const customizationIds = new Set([
            ...addons.map((a) => a.menuItemId),
            ...variants.map((v) => v.menuItemId),
        ]);
        const restMap = new Map(restRows.map((r) => [r.id, r]));
        const catMap = new Map(catRows.map((c) => [c.id, c.restaurantId]));
        const vendorMap = new Map(inRadius.map((v) => [v.id, v]));
        const timingsByRestaurant = new Map(restRows.map((r) => [r.id, (0, meal_slots_1.effectiveMealTimings)(r.mealTimings)]));
        const now = new Date();
        const discountsByRest = new Map();
        if (this.vendorDiscounts) {
            await Promise.all(restRows.map(async (r) => {
                const discs = await this.vendorDiscounts.getActiveDiscountsForVendor(r.vendorId);
                discountsByRest.set(r.id, discs);
            }));
        }
        const candidates = itemRows
            .map((item) => {
            const rId = catMap.get(item.menuCategoryId);
            if (!rId)
                return null;
            const rest = restMap.get(rId);
            if (!rest)
                return null;
            const v = vendorMap.get(rest.vendorId);
            if (!v || v.showInApp === false)
                return null;
            const timings = timingsByRestaurant.get(rId) || [];
            const servedNow = (0, meal_slots_1.isServedNow)(item.mealSlots, timings, now);
            const discounts = discountsByRest.get(rId) || [];
            const disc = this.vendorDiscounts
                ? this.vendorDiscounts.calculateItemDiscount(item.price, discounts, { menuItemId: item.id })
                : { price: item.price, originalPrice: item.price, discountApplied: false };
            const finalPrice = Math.round(disc.price);
            if (finalPrice > 99 || finalPrice <= 0)
                return null;
            const salesCount = salesMap.get(item.id) || 0;
            const openNow = (v.isOpen ?? false) && (0, catalog_types_1.isVendorOpenNow)(v);
            return {
                id: item.id,
                restaurantId: rest.id,
                restaurantName: rest.name,
                name: item.name,
                description: item.description ?? '',
                price: finalPrice,
                originalPrice: disc.discountApplied && disc.originalPrice > finalPrice ? Math.round(disc.originalPrice) : undefined,
                rating: rest.ratingAvg && rest.ratingAvg > 0 ? Math.round(rest.ratingAvg * 10) / 10 : 4.1,
                image: item.imageUrl || 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=500',
                isVeg: item.isVeg !== false,
                hasCustomizations: customizationIds.has(item.id),
                salesCount,
                openNow,
                servedNow,
            };
        })
            .filter((item) => item !== null);
        candidates.sort((a, b) => {
            if (b.salesCount !== a.salesCount)
                return b.salesCount - a.salesCount;
            if (Number(b.servedNow) !== Number(a.servedNow))
                return Number(b.servedNow) - Number(a.servedNow);
            if (Number(b.openNow) !== Number(a.openNow))
                return Number(b.openNow) - Number(a.openNow);
            if (b.rating !== a.rating)
                return b.rating - a.rating;
            return a.name.localeCompare(b.name);
        });
        const vendorCounts = new Map();
        const sectionItems = [];
        for (const item of candidates) {
            const count = vendorCounts.get(item.restaurantId) || 0;
            if (count < MAX_PER_VENDOR) {
                vendorCounts.set(item.restaurantId, count + 1);
                sectionItems.push(item);
                if (sectionItems.length >= MAX_SECTION_ITEMS)
                    break;
            }
        }
        const startIndex = (page - 1) * limit;
        const endIndex = Math.min(startIndex + limit, MAX_SECTION_ITEMS);
        const paginatedItems = startIndex < sectionItems.length ? sectionItems.slice(startIndex, endIndex) : [];
        const hasMore = endIndex < sectionItems.length && endIndex < MAX_SECTION_ITEMS && page < 5;
        return {
            items: paginatedItems,
            page,
            limit,
            total: sectionItems.length,
            hasMore,
        };
    }
    async publicSearch(lat, lng, query) {
        const trimmed = query.trim();
        if (!trimmed) {
            return { products: [], restaurants: [], dishes: [] };
        }
        const inRadius = await this.vendorsInRadius(lat, lng);
        const distanceKm = new Map(inRadius.map((v) => [v.id, (0, catalog_types_1.haversineKm)(lat, lng, v.pickupLat, v.pickupLng)]));
        const productVendorIds = inRadius.filter((v) => v.type !== 'restaurant').map((v) => v.id);
        const restaurantVendorIds = inRadius.filter((v) => v.type !== 'grocery').map((v) => v.id);
        let productsList = [];
        if (productVendorIds.length > 0) {
            const pRows = await this.db
                .select({ vendorProduct: schema_1.vendorProducts, product: schema_1.products })
                .from(schema_1.vendorProducts)
                .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.vendorProducts.vendorId, productVendorIds), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.isAvailable, true), (0, drizzle_orm_1.eq)(schema_1.products.status, 'active'), (0, drizzle_orm_1.ilike)(schema_1.products.name, `%${trimmed}%`)));
            productsList = await this.aggregateByProduct(pRows, (await this.categoryIndex()).byId);
        }
        const vendorMap = new Map(inRadius.map((v) => [v.id, v]));
        let matchedRestaurants = [];
        if (restaurantVendorIds.length > 0) {
            const rows = await this.db
                .select()
                .from(schema_1.restaurants)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.restaurants.vendorId, restaurantVendorIds), (0, drizzle_orm_1.eq)(schema_1.restaurants.isOpen, true), (0, drizzle_orm_1.or)((0, drizzle_orm_1.ilike)(schema_1.restaurants.name, `%${trimmed}%`), (0, drizzle_orm_1.ilike)(schema_1.restaurants.cuisineTags, `%${trimmed}%`))));
            matchedRestaurants = rows
                .map((r) => ({
                ...r,
                mealTimings: (0, meal_slots_1.mealTimingsView)(r.mealTimings),
                businessHours: vendorMap.get(r.vendorId)?.businessHours ?? null,
                distanceKm: (0, catalog_types_1.roundKm)(distanceKm.get(r.vendorId)),
            }))
                .sort((a, b) => a.distanceKm - b.distanceKm);
        }
        let dishesList = [];
        if (restaurantVendorIds.length > 0) {
            const activeRestaurants = await this.db
                .select()
                .from(schema_1.restaurants)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.restaurants.vendorId, restaurantVendorIds), (0, drizzle_orm_1.eq)(schema_1.restaurants.isOpen, true)));
            const restIds = activeRestaurants.map((r) => r.id);
            if (restIds.length > 0) {
                const catRows = await this.db
                    .select()
                    .from(schema_1.menuCategories)
                    .where((0, drizzle_orm_1.inArray)(schema_1.menuCategories.restaurantId, restIds));
                const catIds = catRows.map((c) => c.id);
                if (catIds.length > 0) {
                    const restMap = new Map(activeRestaurants.map((r) => [r.id, r]));
                    const catMap = new Map(catRows.map((c) => [c.id, c.restaurantId]));
                    const timingsByRestaurant = new Map(activeRestaurants.map((r) => [r.id, (0, meal_slots_1.effectiveMealTimings)(r.mealTimings)]));
                    const now = new Date();
                    const itemRows = await this.db
                        .select()
                        .from(schema_1.menuItems)
                        .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.menuItems.menuCategoryId, catIds), (0, drizzle_orm_1.eq)(schema_1.menuItems.isAvailable, true), (0, drizzle_orm_1.ilike)(schema_1.menuItems.name, `%${trimmed}%`)));
                    dishesList = itemRows
                        .filter((item) => (0, meal_slots_1.isServedNow)(item.mealSlots, timingsByRestaurant.get(catMap.get(item.menuCategoryId)), now))
                        .map((item) => {
                        const rId = catMap.get(item.menuCategoryId);
                        const rest = restMap.get(rId);
                        return {
                            id: item.id,
                            restaurantId: rId,
                            restaurantName: rest?.name ?? 'Restaurant',
                            name: item.name,
                            description: item.description,
                            price: item.price,
                            imageUrl: item.imageUrl,
                            isVeg: item.isVeg,
                            isAvailable: item.isAvailable,
                            mealSlots: item.mealSlots ?? [],
                        };
                    });
                }
            }
        }
        return {
            products: productsList,
            restaurants: matchedRestaurants,
            dishes: dishesList,
        };
    }
    async getOrCreateRestaurant(vendorId) {
        const [existing] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, vendorId)).limit(1);
        if (existing)
            return existing;
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendorId)).limit(1);
        if (!vendor)
            throw new common_1.NotFoundException('Vendor not found');
        const [created] = await this.db.insert(schema_1.restaurants).values({ vendorId, name: vendor.businessName }).returning();
        return created;
    }
    async recalcRestaurantRating(restaurantId) {
        const rows = await this.db
            .select({ rating: schema_1.foodOrderRatings.rating })
            .from(schema_1.foodOrderRatings)
            .where((0, drizzle_orm_1.eq)(schema_1.foodOrderRatings.restaurantId, restaurantId));
        const avg = rows.length ? rows.reduce((sum, r) => sum + r.rating, 0) / rows.length : 0;
        await this.db
            .update(schema_1.restaurants)
            .set({ ratingAvg: Math.round(avg * 10) / 10 })
            .where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, restaurantId));
    }
    async updateRestaurant(vendorId, dto) {
        const restaurant = await this.getOrCreateRestaurant(vendorId);
        if (dto.imageUrl !== undefined && restaurant.imageUrl && restaurant.imageUrl !== dto.imageUrl) {
            await this.uploads?.deleteMedia(restaurant.imageUrl);
        }
        const [updated] = await this.db
            .update(schema_1.restaurants)
            .set(dto)
            .where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, restaurant.id))
            .returning();
        return updated;
    }
    async getMealTimings(vendorId) {
        const restaurant = await this.getOrCreateRestaurant(vendorId);
        return (0, meal_slots_1.mealTimingsView)(restaurant.mealTimings);
    }
    async updateMealTimings(vendorId, dto) {
        (0, meal_slots_1.validateMealTimings)(dto.timings);
        const restaurant = await this.getOrCreateRestaurant(vendorId);
        const [updated] = await this.db
            .update(schema_1.restaurants)
            .set({ mealTimings: dto.timings.map(({ slot, start, end }) => ({ slot, start, end })) })
            .where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, restaurant.id))
            .returning();
        return (0, meal_slots_1.mealTimingsView)(updated.mealTimings);
    }
    async listMenuCategories(vendorId) {
        const restaurant = await this.getOrCreateRestaurant(vendorId);
        return this.db.select().from(schema_1.menuCategories).where((0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id));
    }
    async createMenuCategory(vendorId, dto) {
        const restaurant = await this.getOrCreateRestaurant(vendorId);
        const [row] = await this.db
            .insert(schema_1.menuCategories)
            .values({ restaurantId: restaurant.id, name: dto.name, sortOrder: dto.sortOrder ?? 0 })
            .returning();
        return row;
    }
    async requireOwnMenuCategory(vendorId, id) {
        const restaurant = await this.getOrCreateRestaurant(vendorId);
        const [row] = await this.db.select().from(schema_1.menuCategories).where((0, drizzle_orm_1.eq)(schema_1.menuCategories.id, id)).limit(1);
        if (!row || row.restaurantId !== restaurant.id)
            throw new common_1.NotFoundException('Menu category not found');
        return row;
    }
    async updateMenuCategory(vendorId, id, dto) {
        await this.requireOwnMenuCategory(vendorId, id);
        const [updated] = await this.db.update(schema_1.menuCategories).set(dto).where((0, drizzle_orm_1.eq)(schema_1.menuCategories.id, id)).returning();
        return updated;
    }
    async deleteMenuCategory(vendorId, id) {
        await this.requireOwnMenuCategory(vendorId, id);
        const items = await this.db
            .select({ imageUrl: schema_1.menuItems.imageUrl })
            .from(schema_1.menuItems)
            .where((0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, id));
        await this.db.delete(schema_1.menuCategories).where((0, drizzle_orm_1.eq)(schema_1.menuCategories.id, id));
        for (const item of items) {
            if (item.imageUrl) {
                await this.uploads?.deleteMedia(item.imageUrl);
            }
        }
    }
    async listMenuItems(vendorId, menuCategoryId) {
        const restaurant = await this.getOrCreateRestaurant(vendorId);
        const cats = await this.db.select().from(schema_1.menuCategories).where((0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id));
        const catIds = cats.map((c) => c.id);
        if (catIds.length === 0)
            return [];
        const [items, vendorComm] = await Promise.all([
            this.db
                .select()
                .from(schema_1.menuItems)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.menuItems.menuCategoryId, catIds), menuCategoryId ? (0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, menuCategoryId) : undefined)),
            this.resolveVendorCommission(vendorId),
        ]);
        const itemIds = items.map((i) => i.id);
        const addons = itemIds.length
            ? await this.db.select().from(schema_1.menuItemAddons).where((0, drizzle_orm_1.inArray)(schema_1.menuItemAddons.menuItemId, itemIds))
            : [];
        const variants = itemIds.length
            ? await this.db.select().from(schema_1.menuItemVariants).where((0, drizzle_orm_1.inArray)(schema_1.menuItemVariants.menuItemId, itemIds))
            : [];
        return items.map((item) => ({
            ...item,
            commissionPct: item.commissionPct != null ? item.commissionPct : vendorComm.commissionPct,
            commissionType: item.commissionType === 'fixed' || (item.commissionPct == null && vendorComm.commissionType === 'fixed')
                ? 'fixed'
                : 'percentage',
            commissionFixed: item.commissionType === 'fixed'
                ? (item.commissionFixed ?? null)
                : item.commissionPct == null && vendorComm.commissionType === 'fixed'
                    ? vendorComm.commissionFixed
                    : null,
            prepTimeMinutes: item.prepTimeMinutes ?? null,
            addons: addons.filter((a) => a.menuItemId === item.id),
            variants: variants.filter((v) => v.menuItemId === item.id),
        }));
    }
    async createMenuItem(vendorId, dto) {
        await this.requireOwnMenuCategory(vendorId, dto.menuCategoryId);
        const [item] = await this.db
            .insert(schema_1.menuItems)
            .values({
            menuCategoryId: dto.menuCategoryId,
            name: dto.name,
            description: dto.description,
            price: dto.price,
            imageUrl: dto.imageUrl,
            isVeg: dto.isVeg ?? true,
            prepTimeMinutes: dto.prepTimeMinutes ?? null,
            mealSlots: (0, meal_slots_1.normalizeMealSlots)(dto.mealSlots),
        })
            .returning();
        const addons = await this.replaceAddons(item.id, dto.addons);
        const variants = await this.replaceVariants(item.id, dto.variants);
        return { ...item, addons, variants };
    }
    async requireOwnMenuItem(vendorId, id) {
        const restaurant = await this.getOrCreateRestaurant(vendorId);
        const [row] = await this.db.select().from(schema_1.menuItems).where((0, drizzle_orm_1.eq)(schema_1.menuItems.id, id)).limit(1);
        if (!row)
            throw new common_1.NotFoundException('Menu item not found');
        const [cat] = await this.db.select().from(schema_1.menuCategories).where((0, drizzle_orm_1.eq)(schema_1.menuCategories.id, row.menuCategoryId)).limit(1);
        if (!cat || cat.restaurantId !== restaurant.id)
            throw new common_1.ForbiddenException('Not your menu item');
        return row;
    }
    async updateMenuItem(vendorId, id, dto) {
        const existing = await this.requireOwnMenuItem(vendorId, id);
        if (dto.imageUrl !== undefined &&
            existing.imageUrl &&
            existing.imageUrl !== (dto.imageUrl || null)) {
            await this.uploads?.deleteMedia(existing.imageUrl);
        }
        const { addons, variants, mealSlots, ...fields } = dto;
        const updateData = {
            ...fields,
            ...(fields.imageUrl !== undefined ? { imageUrl: fields.imageUrl || null } : {}),
            ...(fields.description !== undefined ? { description: fields.description || null } : {}),
            ...(mealSlots !== undefined ? { mealSlots: (0, meal_slots_1.normalizeMealSlots)(mealSlots) } : {}),
        };
        const [updated] = await this.db.update(schema_1.menuItems).set(updateData).where((0, drizzle_orm_1.eq)(schema_1.menuItems.id, id)).returning();
        const finalAddons = addons !== undefined
            ? await this.replaceAddons(id, addons)
            : await this.db.select().from(schema_1.menuItemAddons).where((0, drizzle_orm_1.eq)(schema_1.menuItemAddons.menuItemId, id));
        const finalVariants = variants !== undefined
            ? await this.replaceVariants(id, variants)
            : await this.db.select().from(schema_1.menuItemVariants).where((0, drizzle_orm_1.eq)(schema_1.menuItemVariants.menuItemId, id));
        return { ...updated, addons: finalAddons, variants: finalVariants };
    }
    async deleteMenuItem(vendorId, id) {
        const item = await this.requireOwnMenuItem(vendorId, id);
        await this.db.delete(schema_1.menuItems).where((0, drizzle_orm_1.eq)(schema_1.menuItems.id, id));
        if (item.imageUrl) {
            await this.uploads?.deleteMedia(item.imageUrl);
        }
    }
    async replaceAddons(menuItemId, addons) {
        await this.db.delete(schema_1.menuItemAddons).where((0, drizzle_orm_1.eq)(schema_1.menuItemAddons.menuItemId, menuItemId));
        if (!addons || addons.length === 0)
            return [];
        return this.db
            .insert(schema_1.menuItemAddons)
            .values(addons.map((a) => ({ menuItemId, name: a.name, price: a.price, isRequired: a.isRequired ?? false })))
            .returning();
    }
    async replaceVariants(menuItemId, variants, basePrice) {
        await this.db.delete(schema_1.menuItemVariants).where((0, drizzle_orm_1.eq)(schema_1.menuItemVariants.menuItemId, menuItemId));
        if (!variants || variants.length === 0)
            return [];
        return this.db
            .insert(schema_1.menuItemVariants)
            .values(variants.map((v) => ({
            menuItemId,
            name: v.name,
            priceDelta: v.priceDelta !== undefined
                ? v.priceDelta
                : typeof v.price === 'number'
                    ? basePrice !== undefined
                        ? v.price - basePrice
                        : v.price
                    : 0,
            isDefault: v.isDefault ?? false,
        })))
            .returning();
    }
    async createProductSuggestion(vendor, dto) {
        const { byId } = await this.categoryIndex();
        const category = byId.get(dto.categoryId);
        if (!category || (category.ownerVendorId !== null && category.ownerVendorId !== vendor.id)) {
            throw new common_1.NotFoundException('Category not found');
        }
        const categoryId = (0, catalog_ownership_1.laojiCategoryId)(category.id, byId);
        if (byId.get(categoryId)?.ownerVendorId !== null) {
            throw new common_1.BadRequestException(`"${category.name}" is your store's own category. Pick one of Laoji's categories, or suggest "${category.name}" as a new category first.`);
        }
        const [row] = await this.db
            .insert(schema_1.productSuggestions)
            .values({
            vendorId: vendor.id,
            name: dto.name.trim(),
            categoryId,
            unit: dto.unit.trim(),
            size: dto.size?.trim() || undefined,
            imageUrl: dto.imageUrl,
        })
            .returning();
        const [vendorRow] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendor.id)).limit(1);
        this.notifications.notifyAllAdminsPush('product_suggestion', (0, product_suggestion_1.productSuggestionCreatedAdminPush)(dto.name.trim(), category.name, vendorRow?.businessName));
        return row;
    }
    listMyProductSuggestions(vendorId) {
        return this.db
            .select()
            .from(schema_1.productSuggestions)
            .where((0, drizzle_orm_1.eq)(schema_1.productSuggestions.vendorId, vendorId))
            .orderBy((0, drizzle_orm_1.desc)(schema_1.productSuggestions.createdAt));
    }
    async listProductSuggestions(status) {
        const rows = await this.db
            .select({ suggestion: schema_1.productSuggestions, vendor: schema_1.vendors, category: schema_1.categories })
            .from(schema_1.productSuggestions)
            .innerJoin(schema_1.vendors, (0, drizzle_orm_1.eq)(schema_1.productSuggestions.vendorId, schema_1.vendors.id))
            .innerJoin(schema_1.categories, (0, drizzle_orm_1.eq)(schema_1.productSuggestions.categoryId, schema_1.categories.id))
            .where(status ? (0, drizzle_orm_1.eq)(schema_1.productSuggestions.status, status) : undefined)
            .orderBy((0, drizzle_orm_1.desc)(schema_1.productSuggestions.createdAt));
        return rows.map(({ suggestion, vendor, category }) => ({
            ...suggestion,
            vendorName: vendor.businessName,
            categoryName: category.name,
        }));
    }
    async requirePendingSuggestion(id) {
        const [row] = await this.db.select().from(schema_1.productSuggestions).where((0, drizzle_orm_1.eq)(schema_1.productSuggestions.id, id)).limit(1);
        if (!row)
            throw new common_1.NotFoundException('Suggestion not found');
        if (row.status !== 'pending')
            throw new common_1.ConflictException('Suggestion has already been reviewed');
        return row;
    }
    async approveProductSuggestion(adminUserId, id) {
        const suggestion = await this.requirePendingSuggestion(id);
        const product = await this.createProduct({
            categoryId: suggestion.categoryId,
            name: suggestion.name,
            unit: suggestion.unit,
            size: suggestion.size ?? undefined,
            imageUrl: suggestion.imageUrl ?? undefined,
        });
        const [updated] = await this.db
            .update(schema_1.productSuggestions)
            .set({ status: 'approved', productId: product.id, reviewedBy: adminUserId, reviewedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.productSuggestions.id, id))
            .returning();
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, suggestion.vendorId)).limit(1);
        if (vendor) {
            this.notifications.notifyPush(vendor.userId, 'product_suggestion_approved', (0, product_suggestion_1.productSuggestionApprovedVendorPush)(suggestion.name));
        }
        return { ...updated, product };
    }
    async rejectProductSuggestion(adminUserId, id, reason) {
        const suggestion = await this.requirePendingSuggestion(id);
        const [updated] = await this.db
            .update(schema_1.productSuggestions)
            .set({ status: 'rejected', rejectionReason: reason, reviewedBy: adminUserId, reviewedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.productSuggestions.id, id))
            .returning();
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, suggestion.vendorId)).limit(1);
        if (vendor) {
            this.notifications.notifyPush(vendor.userId, 'product_suggestion_rejected', (0, product_suggestion_1.productSuggestionRejectedVendorPush)(suggestion.name));
        }
        return updated;
    }
    async createCategorySuggestion(vendor, dto) {
        if (!catalog_types_1.BUSINESS_TYPE_ROOT_CATEGORY[vendor.businessType]) {
            throw new common_1.BadRequestException('Restaurants manage menu categories from the menu screen');
        }
        const name = dto.name.trim();
        if (name.length < 2)
            throw new common_1.BadRequestException('Category name is required');
        const scope = await this.vendorCategories(vendor);
        const parentIds = new Set(scope.all.map((c) => c.parentId));
        const offered = scope.all.find((c) => scope.isTemplateFor(c) && !parentIds.has(c.id) && sameName(c.name, name));
        if (offered) {
            throw new common_1.ConflictException(`Laoji already has a "${offered.name}" category. Add it to your store from Laoji's categories.`);
        }
        const [pending] = await this.db
            .select({ id: schema_1.categorySuggestions.id })
            .from(schema_1.categorySuggestions)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.categorySuggestions.vendorId, vendor.id), (0, drizzle_orm_1.eq)(schema_1.categorySuggestions.status, 'pending'), (0, drizzle_orm_1.sql) `lower(${schema_1.categorySuggestions.name}) = lower(${name})`))
            .limit(1);
        if (pending)
            throw new common_1.ConflictException(`You have already suggested "${name}". Laoji will review it soon.`);
        const [row] = await this.db
            .insert(schema_1.categorySuggestions)
            .values({ vendorId: vendor.id, name, businessType: vendor.businessType, note: dto.note?.trim() || null })
            .returning();
        const [vendorRow] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendor.id)).limit(1);
        this.notifications.notifyAllAdminsPush('category_suggestion', (0, category_suggestion_1.categorySuggestionCreatedAdminPush)(name, vendor.businessType, vendorRow?.businessName));
        return row;
    }
    listMyCategorySuggestions(vendorId) {
        return this.db
            .select()
            .from(schema_1.categorySuggestions)
            .where((0, drizzle_orm_1.eq)(schema_1.categorySuggestions.vendorId, vendorId))
            .orderBy((0, drizzle_orm_1.desc)(schema_1.categorySuggestions.createdAt));
    }
    async listCategorySuggestions(status) {
        const rows = await this.db
            .select({ suggestion: schema_1.categorySuggestions, vendor: schema_1.vendors })
            .from(schema_1.categorySuggestions)
            .innerJoin(schema_1.vendors, (0, drizzle_orm_1.eq)(schema_1.categorySuggestions.vendorId, schema_1.vendors.id))
            .where(status ? (0, drizzle_orm_1.eq)(schema_1.categorySuggestions.status, status) : undefined)
            .orderBy((0, drizzle_orm_1.desc)(schema_1.categorySuggestions.createdAt));
        return rows.map(({ suggestion, vendor }) => ({ ...suggestion, vendorName: vendor.businessName }));
    }
    async requirePendingCategorySuggestion(id) {
        const [row] = await this.db.select().from(schema_1.categorySuggestions).where((0, drizzle_orm_1.eq)(schema_1.categorySuggestions.id, id)).limit(1);
        if (!row)
            throw new common_1.NotFoundException('Suggestion not found');
        if (row.status !== 'pending')
            throw new common_1.ConflictException('Suggestion has already been reviewed');
        return row;
    }
    async approveCategorySuggestion(adminUserId, id, dto) {
        const suggestion = await this.requirePendingCategorySuggestion(id);
        const name = dto.name?.trim() || suggestion.name;
        let parentId;
        if (dto.parentId) {
            const [parent] = await this.db.select().from(schema_1.categories).where((0, drizzle_orm_1.eq)(schema_1.categories.id, dto.parentId)).limit(1);
            if (!parent || parent.ownerVendorId !== null)
                throw new common_1.NotFoundException('Parent category not found');
            parentId = parent.id;
        }
        else {
            parentId = (await this.businessTypeRoot(suggestion.businessType)).id;
        }
        const [existing] = await this.db
            .select()
            .from(schema_1.categories)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.isNull)(schema_1.categories.ownerVendorId), (0, drizzle_orm_1.eq)(schema_1.categories.parentId, parentId), (0, drizzle_orm_1.sql) `lower(${schema_1.categories.name}) = lower(${name})`))
            .limit(1);
        const category = existing ?? (await this.createCategory({ name, parentId }));
        const [updated] = await this.db
            .update(schema_1.categorySuggestions)
            .set({ status: 'approved', categoryId: category.id, reviewedBy: adminUserId, reviewedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.categorySuggestions.id, id))
            .returning();
        const copies = await this.ownCategoryCopies(suggestion.vendorId);
        if (!copies.has(category.id)) {
            const [own] = await this.db
                .select()
                .from(schema_1.categories)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.categories.ownerVendorId, suggestion.vendorId), (0, drizzle_orm_1.isNull)(schema_1.categories.templateCategoryId), (0, drizzle_orm_1.sql) `lower(${schema_1.categories.name}) = lower(${suggestion.name})`))
                .limit(1);
            if (own) {
                await this.db.update(schema_1.categories).set({ templateCategoryId: category.id }).where((0, drizzle_orm_1.eq)(schema_1.categories.id, own.id));
                await this.moveOwnProducts(suggestion.vendorId, category.id, own.id);
            }
        }
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, suggestion.vendorId)).limit(1);
        if (vendor) {
            this.notifications.notifyPush(vendor.userId, 'category_suggestion_approved', (0, category_suggestion_1.categorySuggestionApprovedVendorPush)(category.name));
        }
        return { ...updated, category };
    }
    async rejectCategorySuggestion(adminUserId, id, reason) {
        const suggestion = await this.requirePendingCategorySuggestion(id);
        const [updated] = await this.db
            .update(schema_1.categorySuggestions)
            .set({ status: 'rejected', rejectionReason: reason, reviewedBy: adminUserId, reviewedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.categorySuggestions.id, id))
            .returning();
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, suggestion.vendorId)).limit(1);
        if (vendor) {
            this.notifications.notifyPush(vendor.userId, 'category_suggestion_rejected', (0, category_suggestion_1.categorySuggestionRejectedVendorPush)(suggestion.name));
        }
        return updated;
    }
    async listVendorsAdmin(opts = {}) {
        const rows = await this.db
            .select({
            vendor: schema_1.vendors,
            user: schema_1.users,
            restaurantImageUrl: schema_1.restaurants.imageUrl,
        })
            .from(schema_1.vendors)
            .innerJoin(schema_1.users, (0, drizzle_orm_1.eq)(schema_1.vendors.userId, schema_1.users.id))
            .leftJoin(schema_1.restaurants, (0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, schema_1.vendors.id))
            .orderBy((0, drizzle_orm_1.asc)(schema_1.vendors.displayOrder), (0, drizzle_orm_1.asc)(schema_1.vendors.createdAt));
        const now = new Date();
        let globalCommission = 10;
        let globalCommissionType = 'percentage';
        let globalCommissionFixed = null;
        const vendorCommissionMap = new Map();
        try {
            const revRows = await this.db.select().from(schema_1.revenueConfig).where((0, drizzle_orm_1.lte)(schema_1.revenueConfig.effectiveFrom, now));
            const latest = (candidates) => candidates.length ? candidates.reduce((a, b) => (a.effectiveFrom > b.effectiveFrom ? a : b)) : null;
            const globalRule = latest(revRows.filter((r) => r.scope === 'global'));
            if (globalRule) {
                globalCommission = Math.round(globalRule.commissionPct * 100 * 10) / 10;
                globalCommissionType = globalRule.commissionType === 'fixed' ? 'fixed' : 'percentage';
                globalCommissionFixed = globalCommissionType === 'fixed' ? (globalRule.commissionFixed ?? 0) : null;
            }
            for (const r of revRows) {
                if (r.scope === 'vendor' && r.scopeRefId) {
                    const allForVendor = revRows.filter((row) => row.scope === 'vendor' && row.scopeRefId === r.scopeRefId);
                    const latestVendorRule = latest(allForVendor);
                    if (latestVendorRule) {
                        const ct = latestVendorRule.commissionType === 'fixed' ? 'fixed' : 'percentage';
                        vendorCommissionMap.set(r.scopeRefId, {
                            pct: Math.round(latestVendorRule.commissionPct * 100 * 10) / 10,
                            type: ct,
                            fixed: ct === 'fixed' ? (latestVendorRule.commissionFixed ?? 0) : null,
                        });
                    }
                }
            }
        }
        catch {
        }
        const restIdRows = rows
            .map(({ vendor }) => vendor.id);
        const restRows = restIdRows.length
            ? await this.db
                .select({ id: schema_1.restaurants.id, vendorId: schema_1.restaurants.vendorId })
                .from(schema_1.restaurants)
                .where((0, drizzle_orm_1.inArray)(schema_1.restaurants.vendorId, restIdRows))
            : [];
        const restIdByVendor = new Map(restRows.map((r) => [r.vendorId, r.id]));
        const dishAvgMap = await this.computeDishAvgPrepTimeMap(restRows.map((r) => r.id));
        const results = rows.map(({ vendor, user, restaurantImageUrl }) => {
            const vc = vendorCommissionMap.get(vendor.id);
            const restId = restIdByVendor.get(vendor.id);
            const dishAvg = restId ? (dishAvgMap.get(restId) ?? null) : null;
            const customAvg = vendor.avgPrepTimeMinutes ?? null;
            return {
                id: vendor.id,
                userId: vendor.userId,
                businessName: vendor.businessName,
                ownerName: vendor.ownerName,
                phone: user.phone,
                email: user.email,
                type: vendor.type,
                businessType: vendor.businessType || (vendor.type === 'restaurant' ? 'restaurant' : 'grocery'),
                businessTypes: (vendor.businessType || (vendor.type === 'restaurant' ? 'restaurant' : 'grocery'))
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                shopAddress: vendor.shopAddress,
                gstNumber: vendor.gstNumber,
                aadhaarNumber: vendor.aadhaarNumber,
                bankAccount: vendor.bankAccount,
                bankIfsc: vendor.bankIfsc,
                upiId: vendor.upiId,
                kycStatus: vendor.kycStatus,
                activity: vendor.isOpen ? 'active' : 'inactive',
                isOpen: vendor.isOpen,
                isOpenNow: (0, catalog_types_1.isVendorOpenNow)(vendor),
                businessHours: vendor.businessHours,
                showInApp: vendor.showInApp ?? true,
                displayOrder: vendor.displayOrder ?? 0,
                deliveryRadiusKm: vendor.radiusKm,
                pickupLat: vendor.pickupLat,
                pickupLng: vendor.pickupLng,
                locationIsDefault: (0, catalog_types_1.isDefaultPickup)(vendor.pickupLat, vendor.pickupLng),
                commissionPct: vc ? vc.pct : globalCommission,
                commissionType: vc ? vc.type : globalCommissionType,
                commissionFixed: vc ? vc.fixed : globalCommissionFixed,
                avgPrepTimeMinutes: customAvg ?? dishAvg,
                customAvgPrepTimeMinutes: customAvg,
                dishAvgPrepTimeMinutes: dishAvg,
                cashbackPct: 5,
                discountPct: 0,
                imageUrl: vendor.imageUrl || restaurantImageUrl || null,
                createdAt: vendor.createdAt,
            };
        });
        if (opts.page && opts.limit) {
            const page = opts.page;
            const limit = opts.limit;
            const offset = (page - 1) * limit;
            const sliced = results.slice(offset, offset + limit);
            return {
                vendors: sliced,
                pagination: {
                    page,
                    limit,
                    total: results.length,
                    totalPages: Math.ceil(results.length / limit),
                },
            };
        }
        return results;
    }
    async getAdminVendor(id) {
        const [row] = await this.db
            .select({
            vendor: schema_1.vendors,
            user: schema_1.users,
        })
            .from(schema_1.vendors)
            .innerJoin(schema_1.users, (0, drizzle_orm_1.eq)(schema_1.vendors.userId, schema_1.users.id))
            .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, id))
            .limit(1);
        if (!row)
            throw new common_1.NotFoundException('Vendor not found');
        const { vendor, user } = row;
        const [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, id)).limit(1);
        let productCount = 0;
        try {
            const vendorProds = await this.db.select().from(schema_1.vendorProducts).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, id));
            productCount = vendorProds.length;
        }
        catch {
        }
        if (restaurant) {
            try {
                const [menuCountRes] = await this.db
                    .select({ count: (0, drizzle_orm_1.sql) `count(*)::int` })
                    .from(schema_1.menuItems)
                    .innerJoin(schema_1.menuCategories, (0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, schema_1.menuCategories.id))
                    .where((0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id));
                const restCount = Number(menuCountRes?.count ?? 0);
                productCount = Math.max(productCount, restCount);
            }
            catch {
            }
        }
        let kycDocs = [];
        try {
            kycDocs = await this.db
                .select({
                id: schema_1.kycDocuments.id,
                userId: schema_1.kycDocuments.userId,
                role: schema_1.kycDocuments.role,
                docType: schema_1.kycDocuments.docType,
                secureUrl: schema_1.kycDocuments.secureUrl,
                publicId: schema_1.kycDocuments.publicId,
                status: schema_1.kycDocuments.status,
                rejectionReason: schema_1.kycDocuments.rejectionReason,
                reviewedBy: schema_1.kycDocuments.reviewedBy,
                reviewedAt: schema_1.kycDocuments.reviewedAt,
                uploadedAt: schema_1.kycDocuments.uploadedAt,
            })
                .from(schema_1.kycDocuments)
                .where((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, vendor.userId))
                .orderBy((0, drizzle_orm_1.desc)(schema_1.kycDocuments.uploadedAt));
        }
        catch {
        }
        const comm = await this.resolveVendorCommission(vendor.id);
        const dishAvgMap = restaurant ? await this.computeDishAvgPrepTimeMap([restaurant.id]) : new Map();
        const dishAvgPrepTimeMinutes = restaurant ? (dishAvgMap.get(restaurant.id) ?? null) : null;
        const customAvgPrepTimeMinutes = vendor.avgPrepTimeMinutes ?? null;
        return {
            id: vendor.id,
            userId: vendor.userId,
            businessName: vendor.businessName,
            ownerName: vendor.ownerName,
            phone: user.phone,
            email: user.email,
            type: vendor.type,
            businessType: vendor.businessType || (vendor.type === 'restaurant' ? 'restaurant' : 'grocery'),
            businessTypes: (vendor.businessType || (vendor.type === 'restaurant' ? 'restaurant' : 'grocery'))
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            shopAddress: vendor.shopAddress,
            gstNumber: vendor.gstNumber,
            aadhaarNumber: vendor.aadhaarNumber,
            bankAccount: vendor.bankAccount,
            bankIfsc: vendor.bankIfsc,
            upiId: vendor.upiId,
            kycStatus: vendor.kycStatus,
            kycDocuments: kycDocs,
            activity: vendor.isOpen ? 'active' : 'inactive',
            isOpen: vendor.isOpen,
            isOpenNow: (0, catalog_types_1.isVendorOpenNow)(vendor),
            businessHours: vendor.businessHours,
            showInApp: vendor.showInApp ?? true,
            displayOrder: vendor.displayOrder ?? 0,
            deliveryRadiusKm: vendor.radiusKm,
            pickupLat: vendor.pickupLat,
            pickupLng: vendor.pickupLng,
            locationIsDefault: (0, catalog_types_1.isDefaultPickup)(vendor.pickupLat, vendor.pickupLng),
            commissionPct: comm.commissionPct,
            commissionType: comm.commissionType,
            commissionFixed: comm.commissionFixed,
            avgPrepTimeMinutes: customAvgPrepTimeMinutes ?? dishAvgPrepTimeMinutes,
            customAvgPrepTimeMinutes,
            dishAvgPrepTimeMinutes,
            cashbackPct: 5,
            discountPct: 0,
            imageUrl: vendor.imageUrl || restaurant?.imageUrl || null,
            rating: restaurant?.ratingAvg ?? 4.8,
            ratingCount: 12,
            productCount,
            createdAt: vendor.createdAt,
        };
    }
    async publicVendorListings(vendorId) {
        let resolvedVendorId = vendorId;
        let [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendorId)).limit(1);
        if (!vendor) {
            const [rest] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, vendorId)).limit(1);
            if (rest) {
                resolvedVendorId = rest.vendorId;
                const [v] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, resolvedVendorId)).limit(1);
                vendor = v;
            }
        }
        if (!vendor || vendor.showInApp === false) {
            throw new common_1.NotFoundException('Store is currently not available');
        }
        const discounts = await this.vendorDiscounts.getActiveDiscountsForVendor(resolvedVendorId);
        const results = [];
        try {
            const vProds = await this.db
                .select({
                id: schema_1.vendorProducts.id,
                price: schema_1.vendorProducts.price,
                stockQty: schema_1.vendorProducts.stockQty,
                isAvailable: schema_1.vendorProducts.isAvailable,
                productId: schema_1.products.id,
                name: schema_1.products.name,
                description: schema_1.products.description,
                unit: schema_1.products.unit,
                imageUrl: schema_1.products.imageUrl,
                categoryId: schema_1.categories.id,
                categoryName: schema_1.categories.name,
                variantGroupId: schema_1.products.variantGroupId,
                variantLabel: schema_1.products.variantLabel,
                attributes: schema_1.products.attributes,
            })
                .from(schema_1.vendorProducts)
                .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
                .leftJoin(schema_1.categories, (0, drizzle_orm_1.eq)(schema_1.products.categoryId, schema_1.categories.id))
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, resolvedVendorId), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.isAvailable, true), (0, drizzle_orm_1.gt)(schema_1.vendorProducts.stockQty, 0), (0, drizzle_orm_1.eq)(schema_1.products.status, 'active')));
            for (const vp of vProds) {
                const disc = this.vendorDiscounts.calculateItemDiscount(vp.price, discounts, { productId: vp.productId });
                const rawSizes = this.grocerySizes ? this.grocerySizes.adminSizesFor(vp, vProds) : [];
                const sizes = rawSizes
                    .filter((s) => s.isAvailable && s.stockQty > 0)
                    .map(({ listingId, productId, label, price, isAvailable }) => ({
                    listingId,
                    productId,
                    label,
                    price,
                    isAvailable,
                }));
                results.push({
                    id: vp.id,
                    itemType: 'grocery',
                    productId: vp.productId,
                    name: vp.name,
                    description: vp.description ?? null,
                    category: vp.categoryName ?? 'General',
                    categoryId: vp.categoryId,
                    price: disc.price,
                    originalPrice: vp.price,
                    discountedPrice: disc.discountApplied ? disc.price : undefined,
                    discountLabel: disc.discountLabel ?? null,
                    unit: vp.unit,
                    available: vp.isAvailable,
                    imageUrl: vp.imageUrl ?? null,
                    isVeg: vp.attributes?.isVeg !== false,
                    variantGroupId: vp.variantGroupId ?? null,
                    variantLabel: vp.variantLabel ?? null,
                    sizes,
                });
            }
        }
        catch (err) {
            console.warn('[publicVendorListings] grocery listings query failed:', err);
        }
        try {
            const [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, resolvedVendorId)).limit(1);
            if (restaurant) {
                const mItems = await this.db
                    .select({
                    id: schema_1.menuItems.id,
                    name: schema_1.menuItems.name,
                    description: schema_1.menuItems.description,
                    price: schema_1.menuItems.price,
                    isAvailable: schema_1.menuItems.isAvailable,
                    imageUrl: schema_1.menuItems.imageUrl,
                    isVeg: schema_1.menuItems.isVeg,
                    categoryId: schema_1.menuCategories.id,
                    categoryName: schema_1.menuCategories.name,
                })
                    .from(schema_1.menuItems)
                    .innerJoin(schema_1.menuCategories, (0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, schema_1.menuCategories.id))
                    .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id), (0, drizzle_orm_1.eq)(schema_1.menuItems.isAvailable, true)));
                const mItemIds = mItems.map((i) => i.id);
                const allVariants = mItemIds.length
                    ? await this.db.select().from(schema_1.menuItemVariants).where((0, drizzle_orm_1.inArray)(schema_1.menuItemVariants.menuItemId, mItemIds))
                    : [];
                const allAddons = mItemIds.length
                    ? await this.db.select().from(schema_1.menuItemAddons).where((0, drizzle_orm_1.inArray)(schema_1.menuItemAddons.menuItemId, mItemIds))
                    : [];
                for (const mi of mItems) {
                    const itemVariants = allVariants.filter((v) => v.menuItemId === mi.id);
                    const itemAddons = allAddons.filter((a) => a.menuItemId === mi.id);
                    const disc = this.vendorDiscounts.calculateItemDiscount(mi.price, discounts, { menuItemId: mi.id });
                    results.push({
                        id: mi.id,
                        itemType: 'menu_item',
                        name: mi.name,
                        description: mi.description,
                        category: mi.categoryName,
                        categoryId: mi.categoryId,
                        price: disc.price,
                        originalPrice: mi.price,
                        discountedPrice: disc.discountApplied ? disc.price : undefined,
                        discountLabel: disc.discountLabel ?? null,
                        unit: 'piece',
                        available: mi.isAvailable,
                        imageUrl: mi.imageUrl,
                        isVeg: mi.isVeg,
                        isCustomisable: itemVariants.length > 0 || itemAddons.length > 0,
                        variants: itemVariants,
                        addons: itemAddons,
                    });
                }
            }
        }
        catch (err) {
            console.warn('[publicVendorListings] restaurant items query failed:', err);
        }
        return results;
    }
    async getAdminVendorListings(vendorId) {
        let resolvedVendorId = vendorId;
        let [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendorId)).limit(1);
        if (!vendor) {
            const [rest] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, vendorId)).limit(1);
            if (rest) {
                resolvedVendorId = rest.vendorId;
                const [v] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, resolvedVendorId)).limit(1);
                vendor = v;
            }
        }
        if (!vendor)
            throw new common_1.NotFoundException('Vendor not found');
        const [discounts, vendorComm] = await Promise.all([
            this.vendorDiscounts.getActiveDiscountsForVendor(resolvedVendorId),
            this.resolveVendorCommission(resolvedVendorId),
        ]);
        const vendorCommissionPct = vendorComm.commissionPct;
        const results = [];
        try {
            const vProds = await this.db
                .select({
                id: schema_1.vendorProducts.id,
                price: schema_1.vendorProducts.price,
                wholesalePrice: schema_1.vendorProducts.wholesalePrice,
                stockQty: schema_1.vendorProducts.stockQty,
                isAvailable: schema_1.vendorProducts.isAvailable,
                customCommissionPct: schema_1.vendorProducts.commissionPct,
                customCommissionType: schema_1.vendorProducts.commissionType,
                customCommissionFixed: schema_1.vendorProducts.commissionFixed,
                productId: schema_1.products.id,
                name: schema_1.products.name,
                description: schema_1.products.description,
                unit: schema_1.products.unit,
                imageUrl: schema_1.products.imageUrl,
                categoryId: schema_1.categories.id,
                categoryName: schema_1.categories.name,
                variantGroupId: schema_1.products.variantGroupId,
                variantLabel: schema_1.products.variantLabel,
                attributes: schema_1.products.attributes,
            })
                .from(schema_1.vendorProducts)
                .innerJoin(schema_1.products, (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, schema_1.products.id))
                .leftJoin(schema_1.categories, (0, drizzle_orm_1.eq)(schema_1.products.categoryId, schema_1.categories.id))
                .where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, resolvedVendorId));
            for (const vp of vProds) {
                const disc = this.vendorDiscounts.calculateItemDiscount(vp.price, discounts, { productId: vp.productId });
                const hasFixedOverride = vp.customCommissionType === 'fixed' && vp.customCommissionFixed != null;
                const hasPctOverride = !hasFixedOverride && vp.customCommissionPct != null;
                const effectiveType = hasFixedOverride
                    ? 'fixed'
                    : hasPctOverride
                        ? 'percentage'
                        : vendorComm.commissionType;
                const effectiveFixed = hasFixedOverride
                    ? vp.customCommissionFixed
                    : !hasPctOverride && vendorComm.commissionType === 'fixed'
                        ? vendorComm.commissionFixed
                        : null;
                results.push({
                    id: vp.id,
                    itemType: 'grocery',
                    productId: vp.productId,
                    name: vp.name,
                    description: vp.description ?? null,
                    category: vp.categoryName ?? 'General',
                    categoryId: vp.categoryId,
                    price: disc.price,
                    wholesalePrice: vp.wholesalePrice ?? null,
                    originalPrice: vp.price,
                    discountedPrice: disc.discountApplied ? disc.price : undefined,
                    discountLabel: disc.discountLabel ?? null,
                    unit: vp.unit,
                    available: vp.isAvailable,
                    imageUrl: vp.imageUrl ?? null,
                    isVeg: vp.attributes?.isVeg !== false,
                    stockQty: vp.stockQty,
                    commissionPct: vp.customCommissionPct != null ? vp.customCommissionPct : vendorCommissionPct,
                    customCommissionPct: vp.customCommissionPct ?? null,
                    commissionType: effectiveType,
                    commissionFixed: effectiveFixed,
                    customCommissionType: hasFixedOverride ? 'fixed' : hasPctOverride ? 'percentage' : null,
                    customCommissionFixed: hasFixedOverride ? vp.customCommissionFixed : null,
                    variantGroupId: vp.variantGroupId ?? null,
                    variantLabel: vp.variantLabel ?? null,
                    sizes: this.grocerySizes ? this.grocerySizes.adminSizesFor(vp, vProds) : [],
                });
            }
        }
        catch (err) {
            console.warn('[getAdminVendorListings] grocery listings query failed:', err);
        }
        try {
            const [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, resolvedVendorId)).limit(1);
            if (restaurant) {
                const mItems = await this.db
                    .select({
                    id: schema_1.menuItems.id,
                    name: schema_1.menuItems.name,
                    description: schema_1.menuItems.description,
                    price: schema_1.menuItems.price,
                    isAvailable: schema_1.menuItems.isAvailable,
                    imageUrl: schema_1.menuItems.imageUrl,
                    isVeg: schema_1.menuItems.isVeg,
                    prepTimeMinutes: schema_1.menuItems.prepTimeMinutes,
                    customCommissionPct: schema_1.menuItems.commissionPct,
                    customCommissionType: schema_1.menuItems.commissionType,
                    customCommissionFixed: schema_1.menuItems.commissionFixed,
                    categoryId: schema_1.menuCategories.id,
                    categoryName: schema_1.menuCategories.name,
                })
                    .from(schema_1.menuItems)
                    .innerJoin(schema_1.menuCategories, (0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, schema_1.menuCategories.id))
                    .where((0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id));
                const mItemIds = mItems.map((i) => i.id);
                const allVariants = mItemIds.length
                    ? await this.db.select().from(schema_1.menuItemVariants).where((0, drizzle_orm_1.inArray)(schema_1.menuItemVariants.menuItemId, mItemIds))
                    : [];
                const allAddons = mItemIds.length
                    ? await this.db.select().from(schema_1.menuItemAddons).where((0, drizzle_orm_1.inArray)(schema_1.menuItemAddons.menuItemId, mItemIds))
                    : [];
                for (const mi of mItems) {
                    const itemVariants = allVariants.filter((v) => v.menuItemId === mi.id);
                    const itemAddons = allAddons.filter((a) => a.menuItemId === mi.id);
                    const disc = this.vendorDiscounts.calculateItemDiscount(mi.price, discounts, { menuItemId: mi.id });
                    const hasFixedOverride = mi.customCommissionType === 'fixed' && mi.customCommissionFixed != null;
                    const hasPctOverride = !hasFixedOverride && mi.customCommissionPct != null;
                    const effectiveType = hasFixedOverride
                        ? 'fixed'
                        : hasPctOverride
                            ? 'percentage'
                            : vendorComm.commissionType;
                    const effectiveFixed = hasFixedOverride
                        ? mi.customCommissionFixed
                        : !hasPctOverride && vendorComm.commissionType === 'fixed'
                            ? vendorComm.commissionFixed
                            : null;
                    results.push({
                        id: mi.id,
                        itemType: 'menu_item',
                        name: mi.name,
                        description: mi.description,
                        category: mi.categoryName,
                        categoryId: mi.categoryId,
                        price: disc.price,
                        originalPrice: mi.price,
                        discountedPrice: disc.discountApplied ? disc.price : undefined,
                        discountLabel: disc.discountLabel ?? null,
                        unit: 'piece',
                        available: mi.isAvailable,
                        imageUrl: mi.imageUrl,
                        isVeg: mi.isVeg,
                        prepTimeMinutes: mi.prepTimeMinutes ?? null,
                        isCustomisable: itemVariants.length > 0 || itemAddons.length > 0,
                        variants: itemVariants,
                        addons: itemAddons,
                        commissionPct: mi.customCommissionPct != null ? mi.customCommissionPct : vendorCommissionPct,
                        customCommissionPct: mi.customCommissionPct ?? null,
                        commissionType: effectiveType,
                        commissionFixed: effectiveFixed,
                        customCommissionType: hasFixedOverride ? 'fixed' : hasPctOverride ? 'percentage' : null,
                        customCommissionFixed: hasFixedOverride ? mi.customCommissionFixed : null,
                    });
                }
            }
        }
        catch (err) {
            console.warn('[getAdminVendorListings] restaurant items query failed:', err);
        }
        return results;
    }
    async addAdminVendorItem(vendorId, dto) {
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendorId)).limit(1);
        if (!vendor)
            throw new common_1.NotFoundException('Vendor not found');
        const vendorComm = await this.resolveVendorCommission(vendorId);
        const vendorCommissionPct = vendorComm.commissionPct;
        const itemCommType = dto.commissionType === 'fixed' ? 'fixed' : 'percentage';
        const itemCommFixed = dto.commissionType === 'fixed' ? (dto.commissionFixed ?? 0) : null;
        const itemCommPct = dto.commissionType === 'fixed'
            ? null
            : dto.commissionPct !== undefined
                ? dto.commissionPct
                : null;
        const isRestaurantItem = dto.itemType === 'menu_item' || (vendor.businessType === 'restaurant' && dto.itemType !== 'grocery');
        if (isRestaurantItem) {
            const restaurant = await this.getOrCreateRestaurant(vendorId);
            let targetCatId = dto.categoryId;
            if (targetCatId) {
                const [cat] = await this.db
                    .select()
                    .from(schema_1.menuCategories)
                    .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.menuCategories.id, targetCatId), (0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id)))
                    .limit(1);
                if (!cat)
                    targetCatId = undefined;
            }
            if (!targetCatId) {
                const [existingCat] = await this.db
                    .select()
                    .from(schema_1.menuCategories)
                    .where((0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id))
                    .limit(1);
                if (existingCat) {
                    targetCatId = existingCat.id;
                }
                else {
                    const [newCat] = await this.db
                        .insert(schema_1.menuCategories)
                        .values({
                        restaurantId: restaurant.id,
                        name: 'Main Menu',
                        sortOrder: 0,
                    })
                        .returning();
                    targetCatId = newCat.id;
                }
            }
            const [item] = await this.db
                .insert(schema_1.menuItems)
                .values({
                menuCategoryId: targetCatId,
                name: dto.name.trim(),
                description: dto.description?.trim() || null,
                price: dto.price,
                imageUrl: dto.imageUrl?.trim() || null,
                isVeg: dto.isVeg ?? true,
                isAvailable: dto.isAvailable ?? true,
                prepTimeMinutes: dto.prepTimeMinutes ?? null,
                commissionPct: itemCommPct,
                commissionType: itemCommType,
                commissionFixed: itemCommFixed,
            })
                .returning();
            if (dto.variants && dto.variants.length > 0) {
                await this.replaceVariants(item.id, dto.variants, dto.price);
            }
            if (dto.addons && dto.addons.length > 0) {
                await this.replaceAddons(item.id, dto.addons);
            }
            const hasFixedOverride = item.commissionType === 'fixed' && item.commissionFixed != null;
            const hasPctOverride = !hasFixedOverride && item.commissionPct != null;
            return {
                id: item.id,
                itemType: 'menu_item',
                name: item.name,
                description: item.description,
                price: item.price,
                unit: 'portion',
                available: item.isAvailable,
                imageUrl: item.imageUrl,
                isVeg: item.isVeg,
                prepTimeMinutes: item.prepTimeMinutes ?? null,
                categoryId: targetCatId,
                isCustomisable: Boolean((dto.variants && dto.variants.length > 0) || (dto.addons && dto.addons.length > 0)),
                commissionPct: item.commissionPct != null ? item.commissionPct : vendorCommissionPct,
                customCommissionPct: item.commissionPct ?? null,
                commissionType: hasFixedOverride ? 'fixed' : hasPctOverride ? 'percentage' : vendorComm.commissionType,
                commissionFixed: hasFixedOverride
                    ? item.commissionFixed
                    : !hasPctOverride && vendorComm.commissionType === 'fixed'
                        ? vendorComm.commissionFixed
                        : null,
                customCommissionType: hasFixedOverride ? 'fixed' : hasPctOverride ? 'percentage' : null,
                customCommissionFixed: hasFixedOverride ? item.commissionFixed : null,
            };
        }
        else {
            let productId = dto.productId;
            if (productId) {
                const [existingProd] = await this.db.select().from(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, productId)).limit(1);
                if (!existingProd)
                    throw new common_1.NotFoundException('Specified product not found');
            }
            else {
                let categoryId = dto.categoryId;
                if (categoryId) {
                    const [cat] = await this.db.select().from(schema_1.categories).where((0, drizzle_orm_1.eq)(schema_1.categories.id, categoryId)).limit(1);
                    if (!cat)
                        categoryId = undefined;
                }
                if (!categoryId) {
                    const [firstCat] = await this.db.select().from(schema_1.categories).limit(1);
                    if (!firstCat)
                        throw new common_1.BadRequestException('No categories exist in database');
                    categoryId = firstCat.id;
                }
                const [createdProd] = await this.db
                    .insert(schema_1.products)
                    .values({
                    categoryId,
                    name: dto.name.trim(),
                    description: dto.description?.trim() || null,
                    unit: dto.unit?.trim() || '1 pc',
                    imageUrl: dto.imageUrl?.trim() || null,
                    status: 'active',
                    ownerVendorId: vendor.id,
                })
                    .returning();
                productId = createdProd.id;
            }
            const [existingListing] = await this.db
                .select()
                .from(schema_1.vendorProducts)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendor.id), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.productId, productId)))
                .limit(1);
            if (existingListing) {
                const updateCommFields = {};
                if (dto.commissionType === 'fixed') {
                    updateCommFields.commissionType = 'fixed';
                    updateCommFields.commissionFixed = dto.commissionFixed ?? 0;
                    updateCommFields.commissionPct = null;
                }
                else if (dto.commissionType === 'percentage') {
                    updateCommFields.commissionType = 'percentage';
                    updateCommFields.commissionFixed = null;
                    updateCommFields.commissionPct = dto.commissionPct !== undefined ? dto.commissionPct : null;
                }
                else if (dto.commissionPct !== undefined) {
                    updateCommFields.commissionPct = dto.commissionPct;
                }
                const [updated] = await this.db
                    .update(schema_1.vendorProducts)
                    .set({
                    price: dto.price,
                    stockQty: dto.stockQty ?? existingListing.stockQty,
                    isAvailable: dto.isAvailable ?? true,
                    ...updateCommFields,
                    lastRestockedAt: new Date(),
                    updatedAt: new Date(),
                })
                    .where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, existingListing.id))
                    .returning();
                await this.saveGrocerySizes(vendor.id, updated.id, dto.sizes);
                const [prod] = await this.db.select().from(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, productId)).limit(1);
                const hasFixedOverride = updated.commissionType === 'fixed' && updated.commissionFixed != null;
                const hasPctOverride = !hasFixedOverride && updated.commissionPct != null;
                return {
                    id: updated.id,
                    itemType: 'grocery',
                    productId: prod.id,
                    name: prod.name,
                    description: prod.description,
                    price: updated.price,
                    unit: prod.unit,
                    available: updated.isAvailable,
                    imageUrl: prod.imageUrl,
                    categoryId: prod.categoryId,
                    stockQty: updated.stockQty,
                    commissionPct: updated.commissionPct != null ? updated.commissionPct : vendorCommissionPct,
                    customCommissionPct: updated.commissionPct ?? null,
                    commissionType: hasFixedOverride ? 'fixed' : hasPctOverride ? 'percentage' : vendorComm.commissionType,
                    commissionFixed: hasFixedOverride
                        ? updated.commissionFixed
                        : !hasPctOverride && vendorComm.commissionType === 'fixed'
                            ? vendorComm.commissionFixed
                            : null,
                    customCommissionType: hasFixedOverride ? 'fixed' : hasPctOverride ? 'percentage' : null,
                    customCommissionFixed: hasFixedOverride ? updated.commissionFixed : null,
                };
            }
            const [createdListing] = await this.db
                .insert(schema_1.vendorProducts)
                .values({
                vendorId: vendor.id,
                productId,
                price: dto.price,
                stockQty: dto.stockQty ?? 100,
                isAvailable: dto.isAvailable ?? true,
                commissionPct: itemCommPct,
                commissionType: itemCommType,
                commissionFixed: itemCommFixed,
                lastRestockedAt: new Date(),
                updatedAt: new Date(),
            })
                .returning();
            await this.saveGrocerySizes(vendor.id, createdListing.id, dto.sizes);
            const [prod] = await this.db.select().from(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, productId)).limit(1);
            const hasFixedOverride = createdListing.commissionType === 'fixed' && createdListing.commissionFixed != null;
            const hasPctOverride = !hasFixedOverride && createdListing.commissionPct != null;
            return {
                id: createdListing.id,
                itemType: 'grocery',
                productId: prod.id,
                name: prod.name,
                description: prod.description,
                price: createdListing.price,
                unit: prod.unit,
                available: createdListing.isAvailable,
                imageUrl: prod.imageUrl,
                categoryId: prod.categoryId,
                stockQty: createdListing.stockQty,
                commissionPct: createdListing.commissionPct != null ? createdListing.commissionPct : vendorCommissionPct,
                customCommissionPct: createdListing.commissionPct ?? null,
                commissionType: hasFixedOverride ? 'fixed' : hasPctOverride ? 'percentage' : vendorComm.commissionType,
                commissionFixed: hasFixedOverride
                    ? createdListing.commissionFixed
                    : !hasPctOverride && vendorComm.commissionType === 'fixed'
                        ? vendorComm.commissionFixed
                        : null,
                customCommissionType: hasFixedOverride ? 'fixed' : hasPctOverride ? 'percentage' : null,
                customCommissionFixed: hasFixedOverride ? createdListing.commissionFixed : null,
            };
        }
    }
    async saveGrocerySizes(vendorId, listingId, sizes) {
        if (sizes === undefined || !this.grocerySizes)
            return;
        if (!(await this.grocerySizes.isEnabled()))
            return;
        await this.grocerySizes.syncSizes(vendorId, listingId, sizes);
    }
    async updateAdminVendorItem(vendorId, itemId, dto) {
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendorId)).limit(1);
        if (!vendor)
            throw new common_1.NotFoundException('Vendor not found');
        const [vp] = await this.db
            .select()
            .from(schema_1.vendorProducts)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, itemId), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendorId)))
            .limit(1);
        if (vp) {
            const vpUpdates = { updatedAt: new Date() };
            if (dto.price !== undefined)
                vpUpdates.price = dto.price;
            if (dto.wholesalePrice !== undefined)
                vpUpdates.wholesalePrice = dto.wholesalePrice;
            if (dto.isAvailable !== undefined)
                vpUpdates.isAvailable = dto.isAvailable;
            if (dto.stockQty !== undefined)
                vpUpdates.stockQty = dto.stockQty;
            if (dto.commissionType === 'fixed') {
                vpUpdates.commissionType = 'fixed';
                vpUpdates.commissionFixed = dto.commissionFixed ?? 0;
                vpUpdates.commissionPct = null;
            }
            else if (dto.commissionType === 'percentage') {
                vpUpdates.commissionType = 'percentage';
                vpUpdates.commissionFixed = null;
                if (dto.commissionPct !== undefined)
                    vpUpdates.commissionPct = dto.commissionPct;
            }
            else {
                if (dto.commissionPct !== undefined)
                    vpUpdates.commissionPct = dto.commissionPct;
                if (dto.commissionFixed !== undefined)
                    vpUpdates.commissionFixed = dto.commissionFixed;
            }
            await this.db.update(schema_1.vendorProducts).set(vpUpdates).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, vp.id));
            const [prod] = await this.db.select().from(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, vp.productId)).limit(1);
            if (prod) {
                if (prod.ownerVendorId === vendorId) {
                    const prodUpdates = {};
                    if (dto.name !== undefined)
                        prodUpdates.name = dto.name.trim();
                    if (dto.description !== undefined)
                        prodUpdates.description = dto.description?.trim() || null;
                    if (dto.unit !== undefined)
                        prodUpdates.unit = dto.unit.trim();
                    if (dto.imageUrl !== undefined) {
                        prodUpdates.imageUrl = dto.imageUrl?.trim() || null;
                        if (prod.imageUrl && prod.imageUrl !== prodUpdates.imageUrl) {
                            await this.uploads?.deleteMedia(prod.imageUrl);
                        }
                    }
                    if (dto.categoryId !== undefined)
                        prodUpdates.categoryId = dto.categoryId;
                    if (Object.keys(prodUpdates).length > 0) {
                        await this.db.update(schema_1.products).set(prodUpdates).where((0, drizzle_orm_1.eq)(schema_1.products.id, prod.id));
                    }
                }
                else {
                    const hasDetailChanges = (dto.name !== undefined && dto.name.trim() !== prod.name) ||
                        (dto.imageUrl !== undefined && dto.imageUrl?.trim() !== (prod.imageUrl ?? '')) ||
                        (dto.unit !== undefined && dto.unit.trim() !== prod.unit) ||
                        (dto.description !== undefined && dto.description?.trim() !== (prod.description ?? '')) ||
                        (dto.categoryId !== undefined && dto.categoryId !== prod.categoryId);
                    if (hasDetailChanges) {
                        const [copy] = await this.db
                            .insert(schema_1.products)
                            .values({
                            categoryId: dto.categoryId ?? prod.categoryId,
                            brand: prod.brand,
                            name: dto.name?.trim() ?? prod.name,
                            description: dto.description !== undefined ? dto.description?.trim() || null : prod.description,
                            unit: dto.unit?.trim() ?? prod.unit,
                            size: prod.size,
                            mrp: prod.mrp,
                            wholesalePrice: prod.wholesalePrice,
                            sellingPrice: prod.sellingPrice,
                            imageUrl: dto.imageUrl !== undefined ? dto.imageUrl?.trim() || null : prod.imageUrl,
                            attributes: prod.attributes,
                            status: 'active',
                            ownerVendorId: vendorId,
                            templateProductId: prod.id,
                        })
                            .returning();
                        await this.db.update(schema_1.vendorProducts).set({ productId: copy.id }).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, vp.id));
                    }
                }
            }
            await this.saveGrocerySizes(vendorId, vp.id, dto.sizes);
            return { success: true };
        }
        const [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, vendorId)).limit(1);
        if (restaurant) {
            const [mi] = await this.db
                .select({ id: schema_1.menuItems.id, price: schema_1.menuItems.price, imageUrl: schema_1.menuItems.imageUrl })
                .from(schema_1.menuItems)
                .innerJoin(schema_1.menuCategories, (0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, schema_1.menuCategories.id))
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.menuItems.id, itemId), (0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id)))
                .limit(1);
            if (mi) {
                const miUpdates = {};
                if (dto.name !== undefined)
                    miUpdates.name = dto.name.trim();
                if (dto.description !== undefined)
                    miUpdates.description = dto.description?.trim() || null;
                if (dto.price !== undefined)
                    miUpdates.price = dto.price;
                if (dto.imageUrl !== undefined) {
                    miUpdates.imageUrl = dto.imageUrl?.trim() || null;
                    if (mi.imageUrl && mi.imageUrl !== miUpdates.imageUrl) {
                        await this.uploads?.deleteMedia(mi.imageUrl);
                    }
                }
                if (dto.isVeg !== undefined)
                    miUpdates.isVeg = dto.isVeg;
                if (dto.isAvailable !== undefined)
                    miUpdates.isAvailable = dto.isAvailable;
                if (dto.prepTimeMinutes !== undefined)
                    miUpdates.prepTimeMinutes = dto.prepTimeMinutes;
                if (dto.commissionType === 'fixed') {
                    miUpdates.commissionType = 'fixed';
                    miUpdates.commissionFixed = dto.commissionFixed ?? 0;
                    miUpdates.commissionPct = null;
                }
                else if (dto.commissionType === 'percentage') {
                    miUpdates.commissionType = 'percentage';
                    miUpdates.commissionFixed = null;
                    if (dto.commissionPct !== undefined)
                        miUpdates.commissionPct = dto.commissionPct;
                }
                else {
                    if (dto.commissionPct !== undefined)
                        miUpdates.commissionPct = dto.commissionPct;
                    if (dto.commissionFixed !== undefined)
                        miUpdates.commissionFixed = dto.commissionFixed;
                }
                if (dto.categoryId !== undefined) {
                    const [validCat] = await this.db
                        .select()
                        .from(schema_1.menuCategories)
                        .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.menuCategories.id, dto.categoryId), (0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id)))
                        .limit(1);
                    if (validCat)
                        miUpdates.menuCategoryId = validCat.id;
                }
                if (Object.keys(miUpdates).length > 0) {
                    await this.db.update(schema_1.menuItems).set(miUpdates).where((0, drizzle_orm_1.eq)(schema_1.menuItems.id, itemId));
                }
                if (dto.variants !== undefined) {
                    await this.replaceVariants(itemId, dto.variants, dto.price ?? mi.price);
                }
                if (dto.addons !== undefined) {
                    await this.replaceAddons(itemId, dto.addons);
                }
                return { success: true };
            }
        }
        throw new common_1.NotFoundException('Item not found in this vendor catalog');
    }
    async deleteAdminVendorItem(vendorId, itemId) {
        const [vp] = await this.db
            .select()
            .from(schema_1.vendorProducts)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, itemId), (0, drizzle_orm_1.eq)(schema_1.vendorProducts.vendorId, vendorId)))
            .limit(1);
        if (vp) {
            await this.db.delete(schema_1.vendorProducts).where((0, drizzle_orm_1.eq)(schema_1.vendorProducts.id, vp.id));
            const [prod] = await this.db.select().from(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, vp.productId)).limit(1);
            if (prod && prod.ownerVendorId === vendorId) {
                const [ordered] = await this.db
                    .select({ id: schema_1.groceryOrderItems.id })
                    .from(schema_1.groceryOrderItems)
                    .where((0, drizzle_orm_1.eq)(schema_1.groceryOrderItems.productId, prod.id))
                    .limit(1);
                if (!ordered) {
                    await this.db.delete(schema_1.products).where((0, drizzle_orm_1.eq)(schema_1.products.id, prod.id));
                    if (prod.imageUrl) {
                        await this.uploads?.deleteMedia(prod.imageUrl);
                    }
                }
            }
            return { success: true };
        }
        const [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, vendorId)).limit(1);
        if (restaurant) {
            const [mi] = await this.db
                .select({ id: schema_1.menuItems.id, imageUrl: schema_1.menuItems.imageUrl })
                .from(schema_1.menuItems)
                .innerJoin(schema_1.menuCategories, (0, drizzle_orm_1.eq)(schema_1.menuItems.menuCategoryId, schema_1.menuCategories.id))
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.menuItems.id, itemId), (0, drizzle_orm_1.eq)(schema_1.menuCategories.restaurantId, restaurant.id)))
                .limit(1);
            if (mi) {
                await this.db.delete(schema_1.menuItems).where((0, drizzle_orm_1.eq)(schema_1.menuItems.id, mi.id));
                if (mi.imageUrl) {
                    await this.uploads?.deleteMedia(mi.imageUrl);
                }
                return { success: true };
            }
        }
        throw new common_1.NotFoundException('Item not found');
    }
    async bulkDeleteAdminVendorItems(vendorId, itemIds) {
        if (!itemIds || itemIds.length === 0) {
            return { success: true, count: 0 };
        }
        let deletedCount = 0;
        for (const itemId of itemIds) {
            try {
                await this.deleteAdminVendorItem(vendorId, itemId);
                deletedCount++;
            }
            catch (e) {
            }
        }
        return { success: true, count: deletedCount };
    }
    async createAdminVendor(dto, adminUserId) {
        const phone = dto.phone.trim();
        const email = dto.email && dto.email.trim() ? dto.email.trim().toLowerCase() : null;
        const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
        let rand = '';
        for (let i = 0; i < 5; i++) {
            rand += chars.charAt((0, crypto_1.randomInt)(0, chars.length));
        }
        const tempPassword = `LJ#${rand}`;
        const passwordHash = await bcrypt.hash(tempPassword, 10);
        let [user] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)(email ? (0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema_1.users.phone, phone), (0, drizzle_orm_1.ilike)(schema_1.users.email, email)) : (0, drizzle_orm_1.eq)(schema_1.users.phone, phone), (0, drizzle_orm_1.eq)(schema_1.users.role, 'vendor'), (0, drizzle_orm_1.eq)(schema_1.users.status, 'active')))
            .limit(1);
        if (!user) {
            [user] = await this.db
                .insert(schema_1.users)
                .values({
                phone,
                email,
                role: 'vendor',
                status: 'active',
                passwordHash,
                mustChangePassword: true,
            })
                .returning();
        }
        else {
            const [existingVendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.userId, user.id)).limit(1);
            if (existingVendor) {
                throw new common_1.ConflictException(`A vendor profile already exists for phone ${phone} or email ${email ?? ''}`);
            }
            [user] = await this.db
                .update(schema_1.users)
                .set({
                phone,
                ...(email ? { email } : {}),
                passwordHash,
                mustChangePassword: true,
            })
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, user.id))
                .returning();
        }
        const kycStat = (dto.kycStatus === 'verified' || dto.kycStatus === 'rejected') ? dto.kycStatus : 'pending';
        let rawTypes = [];
        if (dto.businessTypes && Array.isArray(dto.businessTypes) && dto.businessTypes.length > 0) {
            rawTypes = dto.businessTypes.map((s) => s.trim().toLowerCase()).filter(Boolean);
        }
        else if (dto.businessType) {
            rawTypes = dto.businessType.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        }
        else if (dto.type === 'restaurant') {
            rawTypes = ['restaurant'];
        }
        else {
            rawTypes = ['grocery'];
        }
        const businessTypeStr = rawTypes.join(',');
        let derivedType = dto.type || 'grocery';
        const hasRestaurant = rawTypes.includes('restaurant');
        const hasOthers = rawTypes.some((t) => t !== 'restaurant');
        if (hasRestaurant && hasOthers)
            derivedType = 'both';
        else if (hasRestaurant)
            derivedType = 'restaurant';
        else if (hasOthers)
            derivedType = 'grocery';
        const [vendor] = await this.db
            .insert(schema_1.vendors)
            .values({
            userId: user.id,
            businessName: dto.businessName.trim(),
            ownerName: dto.ownerName.trim(),
            type: derivedType,
            businessType: businessTypeStr,
            shopAddress: dto.shopAddress?.trim() || null,
            gstNumber: dto.gstNumber?.trim() || null,
            aadhaarNumber: dto.aadhaarNumber?.trim() || null,
            bankAccount: dto.bankAccount?.trim() || null,
            bankIfsc: dto.bankIfsc?.trim().toUpperCase() || null,
            upiId: dto.upiId?.trim() || null,
            pickupLat: dto.pickupLat ?? catalog_types_1.DEFAULT_PICKUP.lat,
            pickupLng: dto.pickupLng ?? catalog_types_1.DEFAULT_PICKUP.lng,
            radiusKm: dto.deliveryRadiusKm ?? 5,
            kycStatus: kycStat,
            isOpen: true,
            showInApp: dto.showInApp ?? true,
            displayOrder: dto.displayOrder ?? 0,
            imageUrl: dto.imageUrl ? dto.imageUrl.trim() : null,
            avgPrepTimeMinutes: dto.avgPrepTimeMinutes ?? null,
        })
            .returning();
        const [existingRest] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, vendor.id)).limit(1);
        if (!existingRest) {
            await this.db.insert(schema_1.restaurants).values({
                vendorId: vendor.id,
                name: dto.businessName.trim(),
                imageUrl: dto.imageUrl ? dto.imageUrl.trim() : null,
            });
        }
        const createCommType = dto.commissionType === 'fixed' ? 'fixed' : 'percentage';
        const hasCreateComm = (createCommType === 'fixed' && dto.commissionFixed !== undefined && dto.commissionFixed !== null && !isNaN(dto.commissionFixed) && dto.commissionFixed >= 0) ||
            (createCommType === 'percentage' && dto.commissionPct !== undefined && !isNaN(dto.commissionPct) && dto.commissionPct >= 0);
        if (hasCreateComm) {
            try {
                const commissionFraction = dto.commissionPct !== undefined && !isNaN(dto.commissionPct) && dto.commissionPct >= 0
                    ? (dto.commissionPct > 1 ? dto.commissionPct / 100 : dto.commissionPct)
                    : 0;
                const commissionFixed = createCommType === 'fixed' ? (dto.commissionFixed ?? 0) : null;
                if (this.revenueConfig) {
                    const currentResolved = await this.revenueConfig.resolve(vendor.id, null);
                    await this.revenueConfig.create(adminUserId || vendor.userId, {
                        scope: 'vendor',
                        scopeRefId: vendor.id,
                        commissionPct: commissionFraction,
                        commissionType: createCommType,
                        commissionFixed,
                        deliveryFeeFlat: currentResolved.deliveryFeeFlat ?? 15,
                        freeDeliveryThreshold: currentResolved.freeDeliveryThreshold ?? 99,
                        deliveryFeeTier1: currentResolved.deliveryFeeTier1 ?? 10,
                        deliveryFeeTier2: currentResolved.deliveryFeeTier2 ?? 15,
                        deliveryFeeTier3: currentResolved.deliveryFeeTier3 ?? 20,
                        minOrderValue: currentResolved.minOrderValue ?? 50,
                        codThreshold: currentResolved.codThreshold ?? undefined,
                        notes: 'Initial commission set during vendor creation',
                        effectiveFrom: new Date().toISOString(),
                    });
                }
                else {
                    await this.db.insert(schema_1.revenueConfig).values({
                        scope: 'vendor',
                        scopeRefId: vendor.id,
                        commissionPct: commissionFraction,
                        commissionType: createCommType,
                        commissionFixed,
                        deliveryFeeFlat: 15,
                        freeDeliveryThreshold: 99,
                        deliveryFeeTier1: 10,
                        deliveryFeeTier2: 15,
                        deliveryFeeTier3: 20,
                        minOrderValue: 50,
                        codThreshold: null,
                        notes: 'Initial commission set during vendor creation',
                        effectiveFrom: new Date(),
                        createdBy: adminUserId || vendor.userId,
                    });
                }
            }
            catch (err) {
                console.error('[CatalogService] Failed to create vendor revenue config:', err);
            }
        }
        if (email) {
            try {
                this.notifications.sendWelcomeVendorEmail({
                    id: user.id,
                    businessName: dto.businessName.trim(),
                    ownerName: dto.ownerName.trim(),
                    email,
                    phone,
                    type: dto.type,
                    tempPassword,
                });
            }
            catch (err) {
                console.error('[CatalogService] Failed to queue welcome vendor email:', err);
            }
        }
        const commissionPct = await this.resolveVendorCommissionPct(vendor.id);
        return {
            id: vendor.id,
            userId: vendor.userId,
            businessName: vendor.businessName,
            ownerName: vendor.ownerName,
            phone,
            email,
            type: vendor.type,
            businessType: vendor.businessType || (vendor.type === 'restaurant' ? 'restaurant' : 'grocery'),
            businessTypes: (vendor.businessType || (vendor.type === 'restaurant' ? 'restaurant' : 'grocery'))
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            shopAddress: vendor.shopAddress,
            gstNumber: vendor.gstNumber,
            aadhaarNumber: vendor.aadhaarNumber,
            bankAccount: vendor.bankAccount,
            bankIfsc: vendor.bankIfsc,
            upiId: vendor.upiId,
            kycStatus: vendor.kycStatus,
            activity: vendor.isOpen ? 'active' : 'inactive',
            deliveryRadiusKm: vendor.radiusKm,
            pickupLat: vendor.pickupLat,
            pickupLng: vendor.pickupLng,
            locationIsDefault: (0, catalog_types_1.isDefaultPickup)(vendor.pickupLat, vendor.pickupLng),
            commissionPct,
            cashbackPct: 5,
            discountPct: 0,
            imageUrl: vendor.imageUrl || null,
            tempPassword,
            createdAt: vendor.createdAt,
        };
    }
    async resetAdminVendorPassword(vendorId, newPassword) {
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendorId)).limit(1);
        if (!vendor)
            throw new common_1.NotFoundException('Vendor not found');
        const passwordHash = await bcrypt.hash(newPassword, 10);
        await this.db
            .update(schema_1.users)
            .set({ passwordHash, mustChangePassword: true })
            .where((0, drizzle_orm_1.eq)(schema_1.users.id, vendor.userId));
        await this.db.update(schema_1.authTokens).set({ revokedAt: new Date() }).where((0, drizzle_orm_1.eq)(schema_1.authTokens.userId, vendor.userId));
        return { success: true, message: 'Vendor password updated.' };
    }
    async reorderVendors(dto) {
        if (dto.orders && Array.isArray(dto.orders)) {
            for (const item of dto.orders) {
                await this.db
                    .update(schema_1.vendors)
                    .set({ displayOrder: item.displayOrder })
                    .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, item.id));
            }
        }
        else if (dto.vendorIds && Array.isArray(dto.vendorIds)) {
            for (let i = 0; i < dto.vendorIds.length; i++) {
                await this.db
                    .update(schema_1.vendors)
                    .set({ displayOrder: i + 1 })
                    .where((0, drizzle_orm_1.eq)(schema_1.vendors.id, dto.vendorIds[i]));
            }
        }
        return this.listVendorsAdmin();
    }
    async updateAdminVendor(id, dto, adminUserId) {
        const [v] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, id)).limit(1);
        if (!v)
            throw new common_1.NotFoundException('Vendor not found');
        const updateFields = {};
        if (dto.businessName !== undefined)
            updateFields.businessName = dto.businessName;
        if (dto.ownerName !== undefined)
            updateFields.ownerName = dto.ownerName;
        if (dto.businessTypes !== undefined || dto.businessType !== undefined) {
            let rawTypes = [];
            if (dto.businessTypes && Array.isArray(dto.businessTypes)) {
                rawTypes = dto.businessTypes.map((s) => s.trim().toLowerCase()).filter(Boolean);
            }
            else if (dto.businessType) {
                rawTypes = dto.businessType.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
            }
            if (rawTypes.length > 0) {
                updateFields.businessType = rawTypes.join(',');
                const hasRestaurant = rawTypes.includes('restaurant');
                const hasOthers = rawTypes.some((t) => t !== 'restaurant');
                if (hasRestaurant && hasOthers)
                    updateFields.type = 'both';
                else if (hasRestaurant)
                    updateFields.type = 'restaurant';
                else
                    updateFields.type = 'grocery';
            }
            else if (dto.businessType !== undefined) {
                updateFields.businessType = dto.businessType;
            }
        }
        else if (dto.type !== undefined) {
            updateFields.type = dto.type;
        }
        if (dto.shopAddress !== undefined)
            updateFields.shopAddress = dto.shopAddress;
        if (dto.deliveryRadiusKm !== undefined)
            updateFields.radiusKm = dto.deliveryRadiusKm;
        if (dto.pickupLat !== undefined && dto.pickupLng !== undefined) {
            updateFields.pickupLat = dto.pickupLat;
            updateFields.pickupLng = dto.pickupLng;
        }
        if (dto.kycStatus !== undefined && dto.kycStatus !== 'unverified')
            updateFields.kycStatus = dto.kycStatus;
        if (dto.activity !== undefined) {
            const active = dto.activity === 'active';
            updateFields.isOpen = active;
        }
        if (dto.showInApp !== undefined) {
            updateFields.showInApp = dto.showInApp;
        }
        if (dto.isOpen !== undefined) {
            updateFields.isOpen = dto.isOpen;
        }
        if (dto.displayOrder !== undefined)
            updateFields.displayOrder = dto.displayOrder;
        if (dto.gstNumber !== undefined)
            updateFields.gstNumber = dto.gstNumber ? dto.gstNumber.trim() : null;
        if (dto.aadhaarNumber !== undefined)
            updateFields.aadhaarNumber = dto.aadhaarNumber ? dto.aadhaarNumber.trim() : null;
        if (dto.bankAccount !== undefined)
            updateFields.bankAccount = dto.bankAccount ? dto.bankAccount.trim() : null;
        if (dto.bankIfsc !== undefined)
            updateFields.bankIfsc = dto.bankIfsc ? dto.bankIfsc.trim().toUpperCase() : null;
        if (dto.upiId !== undefined)
            updateFields.upiId = dto.upiId ? dto.upiId.trim() : null;
        if (dto.avgPrepTimeMinutes !== undefined)
            updateFields.avgPrepTimeMinutes = dto.avgPrepTimeMinutes;
        if (dto.imageUrl !== undefined) {
            updateFields.imageUrl = dto.imageUrl ? dto.imageUrl.trim() : null;
            if (v.imageUrl && v.imageUrl !== updateFields.imageUrl) {
                await this.uploads?.deleteMedia(v.imageUrl);
            }
            await this.db.update(schema_1.restaurants).set({ imageUrl: updateFields.imageUrl }).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, id));
        }
        if (Object.keys(updateFields).length > 0) {
            await this.db.update(schema_1.vendors).set(updateFields).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, id));
            if (updateFields.isOpen !== undefined) {
                await this.db.update(schema_1.restaurants).set({ isOpen: updateFields.isOpen }).where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, id));
            }
        }
        if (dto.phone !== undefined || dto.email !== undefined) {
            const userUpdates = {};
            if (dto.phone !== undefined && dto.phone.trim())
                userUpdates.phone = dto.phone.trim();
            if (dto.email !== undefined)
                userUpdates.email = dto.email.trim() ? dto.email.trim().toLowerCase() : null;
            if (Object.keys(userUpdates).length > 0) {
                await this.db.update(schema_1.users).set(userUpdates).where((0, drizzle_orm_1.eq)(schema_1.users.id, v.userId));
            }
        }
        const hasCommUpdate = dto.commissionType !== undefined ||
            dto.commissionFixed !== undefined ||
            (dto.commissionPct !== undefined && !isNaN(dto.commissionPct) && dto.commissionPct >= 0);
        if (hasCommUpdate) {
            try {
                const currentResolved = this.revenueConfig ? await this.revenueConfig.resolve(id, null) : null;
                const nextType = dto.commissionType !== undefined
                    ? dto.commissionType
                    : currentResolved?.commissionType === 'fixed'
                        ? 'fixed'
                        : 'percentage';
                const nextPct = dto.commissionPct !== undefined && !isNaN(dto.commissionPct) && dto.commissionPct >= 0
                    ? (dto.commissionPct > 1 ? dto.commissionPct / 100 : dto.commissionPct)
                    : (currentResolved?.commissionPct ?? 0);
                const nextFixed = nextType === 'fixed'
                    ? (dto.commissionFixed !== undefined && dto.commissionFixed !== null
                        ? dto.commissionFixed
                        : (currentResolved?.commissionFixed ?? 0))
                    : null;
                const changed = !currentResolved ||
                    currentResolved.commissionType !== nextType ||
                    Math.abs(currentResolved.commissionPct - nextPct) > 0.0001 ||
                    Math.abs((currentResolved.commissionFixed ?? 0) - (nextFixed ?? 0)) > 0.0001;
                if (changed) {
                    if (this.revenueConfig && currentResolved) {
                        await this.revenueConfig.create(adminUserId || v.userId, {
                            scope: 'vendor',
                            scopeRefId: id,
                            commissionPct: nextPct,
                            commissionType: nextType,
                            commissionFixed: nextFixed,
                            deliveryFeeFlat: currentResolved.deliveryFeeFlat ?? 15,
                            freeDeliveryThreshold: currentResolved.freeDeliveryThreshold ?? 99,
                            deliveryFeeTier1: currentResolved.deliveryFeeTier1 ?? 10,
                            deliveryFeeTier2: currentResolved.deliveryFeeTier2 ?? 15,
                            deliveryFeeTier3: currentResolved.deliveryFeeTier3 ?? 20,
                            minOrderValue: currentResolved.minOrderValue ?? 50,
                            codThreshold: currentResolved.codThreshold ?? undefined,
                            notes: 'Updated commission from vendor profile edit',
                            effectiveFrom: new Date().toISOString(),
                        });
                    }
                    else {
                        await this.db.insert(schema_1.revenueConfig).values({
                            scope: 'vendor',
                            scopeRefId: id,
                            commissionPct: nextPct,
                            commissionType: nextType,
                            commissionFixed: nextFixed,
                            deliveryFeeFlat: 15,
                            freeDeliveryThreshold: 99,
                            deliveryFeeTier1: 10,
                            deliveryFeeTier2: 15,
                            deliveryFeeTier3: 20,
                            minOrderValue: 50,
                            codThreshold: null,
                            notes: 'Updated commission from vendor profile edit',
                            effectiveFrom: new Date(),
                            createdBy: adminUserId || v.userId,
                        });
                    }
                }
            }
            catch (err) {
                console.error('[CatalogService] Failed to update vendor revenue config:', err);
            }
        }
        return this.getAdminVendor(id);
    }
    async deleteAdminVendor(id) {
        const [v] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, id)).limit(1);
        if (!v)
            throw new common_1.NotFoundException('Vendor not found');
        const activeGrocery = await this.db
            .select({ id: schema_1.groceryOrders.id })
            .from(schema_1.groceryOrders)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.groceryOrders.vendorId, v.id), (0, drizzle_orm_1.inArray)(schema_1.groceryOrders.status, [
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
            .where((0, drizzle_orm_1.eq)(schema_1.restaurants.vendorId, v.id))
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
            throw new common_1.BadRequestException('Cannot delete vendor while active orders are in progress. Please complete or cancel remaining orders first.');
        }
        const kycDocs = await this.db.select().from(schema_1.kycDocuments).where((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, v.userId));
        await this.db.delete(schema_1.kycDocuments).where((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, v.userId));
        for (const doc of kycDocs) {
            await this.uploads?.deleteMedia(doc.publicId || doc.secureUrl);
        }
        if (v.imageUrl) {
            await this.uploads?.deleteMedia(v.imageUrl);
        }
        if (restaurant?.imageUrl) {
            await this.uploads?.deleteMedia(restaurant.imageUrl);
        }
        await this.db
            .update(schema_1.authTokens)
            .set({ revokedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.authTokens.userId, v.userId));
        try {
            await this.db.delete(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, v.userId));
        }
        catch {
            await this.db.update(schema_1.vendors).set({ isOpen: false }).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, id));
            if (restaurant) {
                await this.db.update(schema_1.restaurants).set({ isOpen: false }).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, restaurant.id));
            }
            await this.db
                .update(schema_1.users)
                .set({ status: 'suspended', phone: null, email: null, name: null })
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, v.userId));
        }
        return { success: true, message: `Vendor ${id} deleted successfully.` };
    }
};
exports.CatalogService = CatalogService;
exports.CatalogService = CatalogService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DRIZZLE)),
    __param(3, (0, common_1.Optional)()),
    __param(4, (0, common_1.Optional)()),
    __param(5, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [Object, notification_service_1.NotificationService,
        vendor_discounts_service_1.VendorDiscountsService,
        uploads_service_1.UploadsService,
        revenue_config_service_1.RevenueConfigService,
        grocery_sizes_service_1.GrocerySizesService])
], CatalogService);
//# sourceMappingURL=catalog.service.js.map