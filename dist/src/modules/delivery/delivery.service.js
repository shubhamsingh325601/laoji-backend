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
var DeliveryService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeliveryService = void 0;
const common_1 = require("@nestjs/common");
const drizzle_orm_1 = require("drizzle-orm");
const crypto_1 = require("crypto");
const database_module_1 = require("../../config/database.module");
const schema_1 = require("../../../drizzle/schema");
const catalog_types_1 = require("../catalog/catalog.types");
const job_queue_service_1 = require("../allocation/job-queue.service");
const payment_service_1 = require("../payment/payment.service");
const notification_service_1 = require("../notification/notification.service");
const ready_for_pickup_1 = require("../notification/templates/push/ready-for-pickup");
const delivery_assigned_1 = require("../notification/templates/push/delivery-assigned");
const picked_up_1 = require("../notification/templates/push/picked-up");
const out_for_delivery_1 = require("../notification/templates/push/out-for-delivery");
const delivered_1 = require("../notification/templates/push/delivered");
const settlement_service_1 = require("../revenue/settlement.service");
const rider_payout_service_1 = require("../revenue/rider-payout.service");
const settlement_summary_1 = require("../notification/templates/email/settlement-summary");
const area_manager_service_1 = require("../area-manager/area-manager.service");
const delivery_constants_1 = require("./delivery.constants");
const DELIVERY_SEQUENCE = ['delivery_assigned', 'picked_up', 'out_for_delivery', 'delivered'];
let DeliveryService = class DeliveryService {
    static { DeliveryService_1 = this; }
    db;
    jobQueue;
    payments;
    notifications;
    settlements;
    areaManagerService;
    riderPayouts;
    logger = new common_1.Logger(DeliveryService_1.name);
    constructor(db, jobQueue, payments, notifications, settlements, areaManagerService, riderPayouts) {
        this.db = db;
        this.jobQueue = jobQueue;
        this.payments = payments;
        this.notifications = notifications;
        this.settlements = settlements;
        this.areaManagerService = areaManagerService;
        this.riderPayouts = riderPayouts;
    }
    orderCode(orderId) {
        return orderId.slice(0, 8).toUpperCase();
    }
    async vendorUserIdForOrder(type, orderId) {
        let vendorId;
        if (type === 'grocery') {
            const [order] = await this.db.select().from(schema_1.groceryOrders).where((0, drizzle_orm_1.eq)(schema_1.groceryOrders.id, orderId)).limit(1);
            vendorId = order?.vendorId ?? undefined;
        }
        else {
            const [order] = await this.db.select().from(schema_1.foodOrders).where((0, drizzle_orm_1.eq)(schema_1.foodOrders.id, orderId)).limit(1);
            const [restaurant] = order ? await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, order.restaurantId)).limit(1) : [];
            vendorId = restaurant?.vendorId;
        }
        if (!vendorId)
            return null;
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, vendorId)).limit(1);
        return vendor?.userId ?? null;
    }
    async getPartnerByUserId(userId) {
        const [row] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.userId, userId)).limit(1);
        return row ?? null;
    }
    async requirePartner(userId) {
        const partner = await this.getPartnerByUserId(userId);
        if (!partner)
            throw new common_1.NotFoundException('Delivery partner profile not set up yet');
        return partner;
    }
    async enrichProfile(partner) {
        const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, partner.userId)).limit(1);
        const groceryDone = await this.db.select().from(schema_1.groceryOrders).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.groceryOrders.deliveryPartnerId, partner.id), (0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'delivered')));
        const foodDone = await this.db.select().from(schema_1.foodOrders).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.foodOrders.deliveryPartnerId, partner.id), (0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'delivered')));
        const totalDeliveries = groceryDone.length + foodDone.length;
        const rejectedDocs = await this.db
            .select()
            .from(schema_1.kycDocuments)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, partner.userId), (0, drizzle_orm_1.eq)(schema_1.kycDocuments.status, 'rejected')));
        return {
            id: partner.id,
            userId: partner.userId,
            name: user?.name ?? null,
            phone: user?.phone ?? null,
            kycStatus: partner.kycStatus,
            vehicleType: partner.vehicleType,
            vehicleNumber: partner.vehicleNumber ?? null,
            vehicleModel: partner.vehicleModel ?? null,
            vehicleLabel: partner.vehicleModel ? `${partner.vehicleModel} (${partner.vehicleNumber || partner.vehicleType})` : null,
            isOnline: partner.isOnline,
            currentLat: partner.currentLat,
            currentLng: partner.currentLng,
            rating: null,
            totalDeliveries,
            city: null,
            joinedAt: partner.createdAt,
            kycRejectionReasons: rejectedDocs.map((d) => d.rejectionReason).filter((r) => !!r),
            updatedAt: partner.updatedAt,
        };
    }
    async upsertProfile(userId, vehicleType, vehicleNumber, vehicleModel) {
        const existing = await this.getPartnerByUserId(userId);
        if (existing) {
            const [updated] = await this.db
                .update(schema_1.deliveryPartners)
                .set({
                vehicleType,
                ...(vehicleNumber !== undefined ? { vehicleNumber } : {}),
                ...(vehicleModel !== undefined ? { vehicleModel } : {}),
                updatedAt: new Date(),
            })
                .where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, existing.id))
                .returning();
            return this.enrichProfile(updated);
        }
        const [created] = await this.db
            .insert(schema_1.deliveryPartners)
            .values({
            userId,
            vehicleType,
            vehicleNumber: vehicleNumber ?? null,
            vehicleModel: vehicleModel ?? null,
        })
            .returning();
        return this.enrichProfile(created);
    }
    async getEnrichedProfile(userId) {
        const partner = await this.requirePartner(userId);
        return this.enrichProfile(partner);
    }
    async setOnline(userId, isOnline) {
        const partner = await this.requirePartner(userId);
        const [updated] = await this.db
            .update(schema_1.deliveryPartners)
            .set({ isOnline, updatedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, partner.id))
            .returning();
        if (!isOnline) {
            const pending = await this.db
                .select()
                .from(schema_1.deliveryAssignments)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.deliveryPartnerId, partner.id), (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.outcome, 'pending')));
            for (const a of pending) {
                this.jobQueue.cancel(a.id);
                await this.db.update(schema_1.deliveryAssignments).set({ outcome: 'timeout' }).where((0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.id, a.id));
                await this.reassign(a);
            }
        }
        if (isOnline) {
            this.assignWaitingOrders().catch((e) => this.logger.error('Failed checking waiting orders on partner online', e));
        }
        return this.enrichProfile(updated);
    }
    async updateLocation(userId, lat, lng) {
        const partner = await this.requirePartner(userId);
        const [updated] = await this.db
            .update(schema_1.deliveryPartners)
            .set({ currentLat: lat, currentLng: lng, updatedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, partner.id))
            .returning();
        if (updated.isOnline) {
            this.assignWaitingOrders().catch((e) => this.logger.error('Failed checking waiting orders on partner location update', e));
        }
        return this.enrichProfile(updated);
    }
    async getHistoryForPartner(userId) {
        const partner = await this.requirePartner(userId);
        const grocery = await this.db
            .select()
            .from(schema_1.groceryOrders)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.groceryOrders.deliveryPartnerId, partner.id), (0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'delivered'), (0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'failed'), (0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'cancelled'))));
        const food = await this.db
            .select()
            .from(schema_1.foodOrders)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.foodOrders.deliveryPartnerId, partner.id), (0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'delivered'), (0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'failed'), (0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'cancelled'))));
        const vendorIds = [...new Set(grocery.map((o) => o.vendorId).filter((id) => !!id))];
        const vendorRows = vendorIds.length ? await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.inArray)(schema_1.vendors.id, vendorIds)) : [];
        const vendorNameById = new Map(vendorRows.map((v) => [v.id, v.businessName]));
        const restaurantIds = [...new Set(food.map((o) => o.restaurantId))];
        const restaurantRows = restaurantIds.length ? await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.inArray)(schema_1.restaurants.id, restaurantIds)) : [];
        const restaurantNameById = new Map(restaurantRows.map((r) => [r.id, r.name]));
        const [grocerySettlements, foodSettlements] = await Promise.all([
            grocery.length ? this.db.select().from(schema_1.settlements).where((0, drizzle_orm_1.inArray)(schema_1.settlements.groceryOrderId, grocery.map((o) => o.id))) : [],
            food.length ? this.db.select().from(schema_1.settlements).where((0, drizzle_orm_1.inArray)(schema_1.settlements.foodOrderId, food.map((o) => o.id))) : [],
        ]);
        const payoutByOrderId = new Map();
        for (const s of [...grocerySettlements, ...foodSettlements]) {
            payoutByOrderId.set((s.groceryOrderId ?? s.foodOrderId), s.deliveryPayout);
        }
        const rows = [
            ...grocery.map((o) => ({
                id: o.id,
                orderId: o.id,
                orderCode: o.id.slice(0, 8).toUpperCase(),
                type: 'grocery',
                route: vendorNameById.get(o.vendorId ?? '') ?? 'Pickup',
                payout: payoutByOrderId.get(o.id) ?? o.riderPayout ?? 0,
                status: (o.status === 'delivered' ? 'delivered' : 'cancelled'),
                completedAt: o.createdAt,
            })),
            ...food.map((o) => ({
                id: o.id,
                orderId: o.id,
                orderCode: o.id.slice(0, 8).toUpperCase(),
                type: 'food',
                route: restaurantNameById.get(o.restaurantId) ?? 'Pickup',
                payout: payoutByOrderId.get(o.id) ?? o.riderPayout ?? 0,
                status: (o.status === 'delivered' ? 'delivered' : 'cancelled'),
                completedAt: o.createdAt,
            })),
        ];
        return rows.sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime());
    }
    async getEarningsForPartner(userId) {
        await this.requirePartner(userId);
        const recent = (await this.getHistoryForPartner(userId)).slice(0, 20);
        const delivered = recent.filter((r) => r.status === 'delivered');
        const now = Date.now();
        const dayMs = 24 * 60 * 60 * 1000;
        const todayRows = delivered.filter((r) => now - r.completedAt.getTime() < dayMs);
        const weekRows = delivered.filter((r) => now - r.completedAt.getTime() < 7 * dayMs);
        const today = { amount: todayRows.reduce((s, r) => s + r.payout, 0), deliveries: todayRows.length };
        const week = { amount: weekRows.reduce((s, r) => s + r.payout, 0), deliveries: weekRows.length };
        const avgPerDelivery = week.deliveries > 0 ? Math.round(week.amount / week.deliveries) : 0;
        return { today, week, avgPerDelivery, nextPayoutDate: null, recent };
    }
    async assignWaitingOrders() {
        try {
            const activeGrocery = await this.db
                .select({ id: schema_1.groceryOrders.id })
                .from(schema_1.groceryOrders)
                .where((0, drizzle_orm_1.inArray)(schema_1.groceryOrders.status, ['ready', 'preparing', 'handed_over', 'vendor_accepted']))
                .limit(10);
            for (const g of activeGrocery) {
                await this.triggerAssignment('grocery', g.id);
            }
            const activeFood = await this.db
                .select({ id: schema_1.foodOrders.id })
                .from(schema_1.foodOrders)
                .where((0, drizzle_orm_1.inArray)(schema_1.foodOrders.status, ['ready', 'preparing', 'handed_over', 'vendor_accepted']))
                .limit(10);
            for (const f of activeFood) {
                await this.triggerAssignment('food', f.id);
            }
        }
        catch (e) {
            this.logger.error('Error in assignWaitingOrders', e);
        }
    }
    async findNearestOnlinePartner(lat, lng, excludePartnerIds) {
        const online = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.isOnline, true));
        const notExcluded = online.filter((p) => !excludePartnerIds.includes(p.id));
        if (notExcluded.length === 0)
            return null;
        const activeCounts = await this.partnersActiveDeliveryCounts(notExcluded.map((p) => p.id));
        const available = notExcluded.filter((p) => (activeCounts.get(p.id) ?? 0) < delivery_constants_1.MAX_CONCURRENT_DELIVERIES);
        if (available.length === 0)
            return null;
        const now = Date.now();
        const fresh = available.filter((p) => now - p.updatedAt.getTime() <= delivery_constants_1.PARTNER_HEARTBEAT_MAX_AGE_MS);
        const candidates = fresh.length > 0 ? fresh : available;
        const withLocation = candidates.filter((p) => p.currentLat !== null && p.currentLng !== null);
        if (withLocation.length > 0) {
            let best = withLocation[0];
            let bestDistance = (0, catalog_types_1.haversineKm)(lat, lng, best.currentLat, best.currentLng);
            for (const p of withLocation.slice(1)) {
                const d = (0, catalog_types_1.haversineKm)(lat, lng, p.currentLat, p.currentLng);
                if (d < bestDistance) {
                    best = p;
                    bestDistance = d;
                }
            }
            return best;
        }
        return candidates[0];
    }
    async partnersActiveDeliveryCounts(partnerIds) {
        if (partnerIds.length === 0)
            return new Map();
        const inFlight = ['delivery_assigned', 'picked_up', 'out_for_delivery'];
        const [grocery, food] = await Promise.all([
            this.db
                .select({ partnerId: schema_1.groceryOrders.deliveryPartnerId })
                .from(schema_1.groceryOrders)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.groceryOrders.deliveryPartnerId, partnerIds), (0, drizzle_orm_1.inArray)(schema_1.groceryOrders.status, [...inFlight]))),
            this.db
                .select({ partnerId: schema_1.foodOrders.deliveryPartnerId })
                .from(schema_1.foodOrders)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.foodOrders.deliveryPartnerId, partnerIds), (0, drizzle_orm_1.inArray)(schema_1.foodOrders.status, [...inFlight]))),
        ]);
        const counts = new Map();
        for (const { partnerId } of [...grocery, ...food]) {
            if (!partnerId)
                continue;
            counts.set(partnerId, (counts.get(partnerId) ?? 0) + 1);
        }
        return counts;
    }
    async partnersWithActiveDelivery(partnerIds) {
        const counts = await this.partnersActiveDeliveryCounts(partnerIds);
        return new Set([...counts.entries()].filter(([, c]) => c >= delivery_constants_1.MAX_CONCURRENT_DELIVERIES).map(([id]) => id));
    }
    async pickupPoint(type, orderId) {
        if (type === 'grocery') {
            const [order] = await this.db.select().from(schema_1.groceryOrders).where((0, drizzle_orm_1.eq)(schema_1.groceryOrders.id, orderId)).limit(1);
            if (!order?.vendorId)
                return null;
            const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, order.vendorId)).limit(1);
            return vendor ? { lat: vendor.pickupLat, lng: vendor.pickupLng } : null;
        }
        const [order] = await this.db.select().from(schema_1.foodOrders).where((0, drizzle_orm_1.eq)(schema_1.foodOrders.id, orderId)).limit(1);
        if (!order)
            return null;
        const [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, order.restaurantId)).limit(1);
        if (!restaurant)
            return null;
        const [vendor] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, restaurant.vendorId)).limit(1);
        return vendor ? { lat: vendor.pickupLat, lng: vendor.pickupLng } : null;
    }
    async triggerAssignment(type, orderId) {
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const [order] = await this.db.select().from(table).where((0, drizzle_orm_1.eq)(table.id, orderId)).limit(1);
        if (!order || order.status === 'cancelled' || order.status === 'failed' || order.deliveryPartnerId) {
            this.jobQueue.cancel(`retry-assignment:${orderId}`);
            return;
        }
        const existing = await this.db
            .select()
            .from(schema_1.deliveryAssignments)
            .where((0, drizzle_orm_1.and)(type === 'grocery'
            ? (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.groceryOrderId, orderId)
            : (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.foodOrderId, orderId), (0, drizzle_orm_1.inArray)(schema_1.deliveryAssignments.outcome, ['pending', 'accepted'])))
            .limit(1);
        if (existing.length > 0)
            return;
        const point = await this.pickupPoint(type, orderId);
        if (!point) {
            return;
        }
        const partner = await this.findNearestOnlinePartner(point.lat, point.lng, []);
        if (!partner) {
            this.logger.warn(`No delivery partner currently available for ${type} order ${orderId}. Retrying matching in 30s.`);
            this.jobQueue.schedule(`retry-assignment:${orderId}`, 30_000, () => this.triggerAssignment(type, orderId));
            return;
        }
        this.jobQueue.cancel(`retry-assignment:${orderId}`);
        await this.createAssignment(type, orderId, partner.id, 1);
    }
    async createAssignment(type, orderId, partnerId, attemptNo) {
        const slaDeadline = new Date(Date.now() + delivery_constants_1.DELIVERY_SLA_SECONDS * 1000);
        const [assignment] = await this.db
            .insert(schema_1.deliveryAssignments)
            .values({
            ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
            deliveryPartnerId: partnerId,
            outcome: 'pending',
            attemptNo,
            slaDeadline,
        })
            .returning();
        this.jobQueue.schedule(assignment.id, delivery_constants_1.DELIVERY_SLA_SECONDS * 1000, () => this.handleTimeout(assignment.id));
        const [partner] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, partnerId)).limit(1);
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const [order] = await this.db.select().from(table).where((0, drizzle_orm_1.eq)(table.id, orderId)).limit(1);
        if (partner && order) {
            const riderPayout = await this.riderPayouts.forOrder(type, orderId);
            this.notifications.notifyPush(partner.userId, 'assignment_offered', (0, ready_for_pickup_1.assignmentOfferedPartnerPush)(this.orderCode(orderId), riderPayout, orderId, type));
        }
        return assignment;
    }
    async handleTimeout(assignmentId) {
        const [assignment] = await this.db.select().from(schema_1.deliveryAssignments).where((0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.id, assignmentId)).limit(1);
        if (!assignment || assignment.outcome !== 'pending')
            return;
        this.logger.log(`Delivery assignment ${assignmentId} timed out (partner ${assignment.deliveryPartnerId})`);
        await this.db.update(schema_1.deliveryAssignments).set({ outcome: 'timeout' }).where((0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.id, assignmentId));
        await this.reassign(assignment);
    }
    async reassign(previous) {
        const type = previous.groceryOrderId ? 'grocery' : 'food';
        const orderId = (previous.groceryOrderId ?? previous.foodOrderId);
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const [order] = await this.db.select().from(table).where((0, drizzle_orm_1.eq)(table.id, orderId)).limit(1);
        if (!order || order.status === 'cancelled' || order.status === 'failed')
            return;
        if (order.deliveryPartnerId || ['delivery_assigned', 'picked_up', 'out_for_delivery', 'delivered'].includes(order.status)) {
            this.jobQueue.cancel(`retry-assignment:${orderId}`);
            return;
        }
        const allAttempts = await this.db
            .select()
            .from(schema_1.deliveryAssignments)
            .where(type === 'grocery' ? (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.groceryOrderId, orderId) : (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.foodOrderId, orderId));
        const roundStart = allAttempts
            .filter((a) => a.attemptNo === 1 && a.createdAt <= previous.createdAt)
            .reduce((latest, a) => (!latest || a.createdAt > latest ? a.createdAt : latest), null);
        const excludeIds = allAttempts
            .filter((a) => !roundStart || a.createdAt >= roundStart)
            .map((a) => a.deliveryPartnerId);
        const point = await this.pickupPoint(type, orderId);
        if (!point)
            return;
        let partner = await this.findNearestOnlinePartner(point.lat, point.lng, excludeIds);
        if (!partner) {
            this.logger.log(`All available delivery partners tried in current cycle for ${type} order ${orderId}. Cycling to keep offering until accepted.`);
            partner = await this.findNearestOnlinePartner(point.lat, point.lng, [previous.deliveryPartnerId]);
            if (!partner) {
                partner = await this.findNearestOnlinePartner(point.lat, point.lng, []);
            }
        }
        if (!partner) {
            this.logger.warn(`No online delivery partners found for ${type} order ${orderId}; retrying in 30s.`);
            this.jobQueue.schedule(`retry-assignment:${orderId}`, 30_000, () => this.triggerAssignment(type, orderId));
            return;
        }
        this.jobQueue.cancel(`retry-assignment:${orderId}`);
        await this.createAssignment(type, orderId, partner.id, previous.attemptNo + 1);
    }
    async requirePendingAssignment(type, orderId, partnerId) {
        const [assignment] = await this.db
            .select()
            .from(schema_1.deliveryAssignments)
            .where((0, drizzle_orm_1.and)(type === 'grocery' ? (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.groceryOrderId, orderId) : (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.foodOrderId, orderId), (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.deliveryPartnerId, partnerId), (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.outcome, 'pending')))
            .limit(1);
        if (!assignment)
            throw new common_1.NotFoundException('No pending assignment for this order and partner');
        return assignment;
    }
    async getOrderDetailForPartner(userId, type, orderId) {
        const partner = await this.requirePartner(userId);
        if (type === 'grocery') {
            const [order] = await this.db.select().from(schema_1.groceryOrders).where((0, drizzle_orm_1.eq)(schema_1.groceryOrders.id, orderId)).limit(1);
            if (!order)
                throw new common_1.NotFoundException('Order not found');
            const items = await this.db.select().from(schema_1.groceryOrderItems).where((0, drizzle_orm_1.eq)(schema_1.groceryOrderItems.groceryOrderId, orderId));
            const productIds = items.map((i) => i.productId);
            const productRows = productIds.length ? await this.db.select().from(schema_1.products).where((0, drizzle_orm_1.inArray)(schema_1.products.id, productIds)) : [];
            const productMap = new Map(productRows.map((p) => [p.id, p.name]));
            const itemsList = items.map((i) => ({
                id: i.id,
                name: productMap.get(i.productId) ?? 'Grocery item',
                qty: i.qty,
                price: i.unitPrice,
            }));
            const [vendor] = order.vendorId
                ? await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, order.vendorId)).limit(1)
                : [];
            const [vendorUser] = vendor ? await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, vendor.userId)).limit(1) : [];
            const [address] = await this.db.select().from(schema_1.addresses).where((0, drizzle_orm_1.eq)(schema_1.addresses.id, order.deliveryAddressId)).limit(1);
            const [customer] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, order.customerId)).limit(1);
            const riderPayout = await this.riderPayouts.forOrder(type, orderId);
            return this.assembleAssignmentView(order, type, items.length, vendor, vendorUser, address, customer, partner.id, riderPayout, undefined, itemsList);
        }
        const [order] = await this.db.select().from(schema_1.foodOrders).where((0, drizzle_orm_1.eq)(schema_1.foodOrders.id, orderId)).limit(1);
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        const items = await this.db.select().from(schema_1.foodOrderItems).where((0, drizzle_orm_1.eq)(schema_1.foodOrderItems.foodOrderId, orderId));
        const menuItemIds = items.map((i) => i.menuItemId);
        const menuItemRows = menuItemIds.length ? await this.db.select().from(schema_1.menuItems).where((0, drizzle_orm_1.inArray)(schema_1.menuItems.id, menuItemIds)) : [];
        const menuMap = new Map(menuItemRows.map((m) => [m.id, m.name]));
        const itemsList = items.map((i) => ({
            id: i.id,
            name: menuMap.get(i.menuItemId) ?? 'Food item',
            qty: i.qty,
            price: i.unitPrice,
        }));
        const [restaurant] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, order.restaurantId)).limit(1);
        const [vendor] = restaurant
            ? await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, restaurant.vendorId)).limit(1)
            : [];
        const [vendorUser] = vendor ? await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, vendor.userId)).limit(1) : [];
        const [address] = await this.db.select().from(schema_1.addresses).where((0, drizzle_orm_1.eq)(schema_1.addresses.id, order.deliveryAddressId)).limit(1);
        const [customer] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, order.customerId)).limit(1);
        const riderPayout = await this.riderPayouts.forOrder(type, orderId);
        return this.assembleAssignmentView(order, type, items.length, vendor, vendorUser, address, customer, partner.id, riderPayout, restaurant?.name, itemsList);
    }
    assembleAssignmentView(order, type, itemCount, vendor, vendorUser, address, customer, requestingPartnerId, riderPayout, restaurantName, itemsList = []) {
        if (order.deliveryPartnerId && order.deliveryPartnerId !== requestingPartnerId) {
            throw new common_1.ForbiddenException('Not your delivery');
        }
        const rawPaymentStatus = (order.paymentStatus ?? 'pending').toLowerCase().trim();
        const isCod = rawPaymentStatus === 'pending_cod' || rawPaymentStatus === 'cod';
        const isPaid = rawPaymentStatus === 'paid' || rawPaymentStatus === 'collected';
        const paymentMethod = isCod ? 'cod' : 'online';
        const collectCashAmount = isCod ? Math.max(0, Math.round(((order.total ?? 0) - (order.walletAmount ?? 0)) * 100) / 100) : 0;
        return {
            id: order.id,
            type,
            status: order.status,
            orderCode: order.id.slice(0, 8).toUpperCase(),
            itemCount,
            riderPayout,
            deliveryFee: riderPayout,
            pickupName: restaurantName ?? vendor?.businessName ?? 'Pickup point',
            pickupAddress: vendor?.shopAddress ?? '',
            pickupPhone: vendorUser?.phone ?? '',
            pickupLat: vendor?.pickupLat ?? null,
            pickupLng: vendor?.pickupLng ?? null,
            dropoffCustomer: customer?.name || customer?.phone || 'Customer',
            dropoffPhone: customer?.phone ?? '',
            dropoffAddress: address?.formattedAddress ?? '',
            dropoffLat: address?.lat ?? null,
            dropoffLng: address?.lng ?? null,
            instructions: order.instructions ?? '',
            total: order.total ?? 0,
            paymentStatus: rawPaymentStatus,
            isCod,
            isPaid,
            paymentMethod,
            collectCashAmount,
            items: itemsList,
        };
    }
    async listIncoming(userId) {
        const partner = await this.requirePartner(userId);
        const rows = await this.db
            .select()
            .from(schema_1.deliveryAssignments)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.deliveryPartnerId, partner.id), (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.outcome, 'pending')));
        return rows;
    }
    async listActive(userId) {
        const partner = await this.requirePartner(userId);
        const grocery = await this.db
            .select()
            .from(schema_1.groceryOrders)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.groceryOrders.deliveryPartnerId, partner.id), (0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'delivery_assigned'), (0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'picked_up'), (0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'out_for_delivery'))));
        const food = await this.db
            .select()
            .from(schema_1.foodOrders)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.foodOrders.deliveryPartnerId, partner.id), (0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'delivery_assigned'), (0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'picked_up'), (0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'out_for_delivery'))));
        return { grocery, food };
    }
    async accept(userId, type, orderId) {
        const partner = await this.requirePartner(userId);
        const assignment = await this.requirePendingAssignment(type, orderId, partner.id);
        this.jobQueue.cancel(assignment.id);
        this.jobQueue.cancel(`retry-assignment:${orderId}`);
        await this.db.update(schema_1.deliveryAssignments).set({ outcome: 'accepted' }).where((0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.id, assignment.id));
        const otp = String((0, crypto_1.randomInt)(0, 1_000_000)).padStart(6, '0');
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const [updated] = await this.db
            .update(table)
            .set({ status: 'delivery_assigned', deliveryPartnerId: partner.id, deliveryOtp: otp })
            .where((0, drizzle_orm_1.eq)(table.id, orderId))
            .returning();
        await this.db.insert(schema_1.orderStatusHistory).values({
            ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
            status: 'delivery_assigned',
            actorRole: 'delivery_partner',
            changedBy: userId,
        });
        this.notifications.notifyPush(updated.customerId, 'delivery_assigned', (0, delivery_assigned_1.deliveryAssignedCustomerPush)(this.orderCode(orderId), orderId, type));
        try {
            let vendorUserId = null;
            if (type === 'grocery' && updated.vendorId) {
                const [v] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, updated.vendorId)).limit(1);
                vendorUserId = v?.userId ?? null;
            }
            else if (type === 'food' && updated.restaurantId) {
                const [r] = await this.db.select().from(schema_1.restaurants).where((0, drizzle_orm_1.eq)(schema_1.restaurants.id, updated.restaurantId)).limit(1);
                if (r) {
                    const [v] = await this.db.select().from(schema_1.vendors).where((0, drizzle_orm_1.eq)(schema_1.vendors.id, r.vendorId)).limit(1);
                    vendorUserId = v?.userId ?? null;
                }
            }
            if (vendorUserId) {
                const [partnerUser] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, partner.userId)).limit(1);
                const partnerName = partnerUser?.name || partnerUser?.phone || 'Delivery partner';
                const partnerPhone = partnerUser?.phone || '';
                this.notifications.notifyPush(vendorUserId, 'delivery_assigned', {
                    title: `Delivery Partner Assigned - #${this.orderCode(orderId)}`,
                    body: `${partnerName} (${partnerPhone}) is on the way to pick up order #${this.orderCode(orderId)}.`,
                    data: { type: 'order', id: orderId, orderType: type, status: 'delivery_assigned' },
                });
            }
        }
        catch (notifyErr) {
            this.logger.warn(`Failed to notify vendor on delivery assignment: ${notifyErr}`);
        }
        return { ok: true };
    }
    async reject(userId, type, orderId) {
        const partner = await this.requirePartner(userId);
        const assignment = await this.requirePendingAssignment(type, orderId, partner.id);
        this.jobQueue.cancel(assignment.id);
        await this.db.update(schema_1.deliveryAssignments).set({ outcome: 'rejected' }).where((0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.id, assignment.id));
        await this.reassign(assignment);
        return { ok: true };
    }
    async requireOwnActiveOrder(type, orderId, partnerId) {
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const [order] = await this.db.select().from(table).where((0, drizzle_orm_1.eq)(table.id, orderId)).limit(1);
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (order.deliveryPartnerId !== partnerId)
            throw new common_1.ForbiddenException('Not your delivery');
        return order;
    }
    async advance(userId, type, orderId, status) {
        const partner = await this.requirePartner(userId);
        const order = await this.requireOwnActiveOrder(type, orderId, partner.id);
        const currentIndex = DELIVERY_SEQUENCE.indexOf(order.status);
        const requestedIndex = DELIVERY_SEQUENCE.indexOf(status);
        if (currentIndex === -1 || requestedIndex !== currentIndex + 1) {
            throw new common_1.BadRequestException(`Cannot move from "${order.status}" to "${status}" — status must advance one step at a time`);
        }
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        await this.db.update(table).set({ status }).where((0, drizzle_orm_1.eq)(table.id, orderId));
        await this.db.insert(schema_1.orderStatusHistory).values({
            ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
            status,
            actorRole: 'delivery_partner',
            changedBy: userId,
        });
        const orderCode = this.orderCode(orderId);
        if (status === 'picked_up') {
            this.notifications.notifyPush(order.customerId, 'picked_up', (0, picked_up_1.pickedUpCustomerPush)(orderCode, orderId, type));
            const vendorUserId = await this.vendorUserIdForOrder(type, orderId);
            if (vendorUserId)
                this.notifications.notifyPush(vendorUserId, 'picked_up', (0, picked_up_1.pickedUpVendorPush)(orderCode, orderId));
        }
        else {
            this.notifications.notifyPush(order.customerId, 'out_for_delivery', (0, out_for_delivery_1.outForDeliveryCustomerPush)(orderCode, orderId, type, order.deliveryOtp));
        }
        return { ok: true };
    }
    async verifyDelivery(userId, type, orderId, otp) {
        const partner = await this.requirePartner(userId);
        const order = await this.requireOwnActiveOrder(type, orderId, partner.id);
        if (order.status === 'delivered') {
            return { ok: true, alreadyDelivered: true };
        }
        const validDeliveryStatuses = ['delivery_assigned', 'handed_over', 'picked_up', 'out_for_delivery'];
        if (!validDeliveryStatuses.includes(order.status)) {
            throw new common_1.BadRequestException(`Order cannot be confirmed while status is "${order.status}"`);
        }
        const cleanInputOtp = String(otp ?? '').trim();
        const cleanStoredOtp = String(order.deliveryOtp ?? '').trim();
        if (!cleanStoredOtp || cleanStoredOtp !== cleanInputOtp) {
            const key = `otp-attempts:${orderId}`;
            const attempts = DeliveryService_1.otpAttempts.get(key) ?? { count: 0, firstAt: Date.now() };
            if (Date.now() - attempts.firstAt > 60_000) {
                DeliveryService_1.otpAttempts.set(key, { count: 1, firstAt: Date.now() });
            }
            else {
                attempts.count += 1;
                DeliveryService_1.otpAttempts.set(key, attempts);
                if (attempts.count >= 5) {
                    throw new common_1.BadRequestException('Too many incorrect OTP attempts — please wait 60 seconds and try again');
                }
            }
            throw new common_1.BadRequestException('Incorrect OTP. Please check the 6-digit code with the customer.');
        }
        DeliveryService_1.otpAttempts.delete(`otp-attempts:${orderId}`);
        await this.completeDelivery(type, orderId, order, userId, { role: 'delivery_partner', userId });
        return { ok: true };
    }
    static otpAttempts = new Map();
    async adminCompleteDelivery(adminUserId, type, orderId) {
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const [order] = await this.db.select().from(table).where((0, drizzle_orm_1.eq)(table.id, orderId)).limit(1);
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (!order.deliveryPartnerId)
            throw new common_1.BadRequestException('Assign a delivery partner before marking this order delivered');
        const [partner] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, order.deliveryPartnerId)).limit(1);
        if (!partner)
            throw new common_1.NotFoundException('Delivery partner not found');
        await this.completeDelivery(type, orderId, order, partner.userId, { role: 'admin', userId: adminUserId });
    }
    async adminAssignPartner(adminUserId, type, orderId, partnerId) {
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const [order] = await this.db.select().from(table).where((0, drizzle_orm_1.eq)(table.id, orderId)).limit(1);
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        const assignable = ['vendor_accepted', 'preparing', 'ready', 'handed_over', 'delivery_assigned', 'picked_up', 'out_for_delivery'];
        if (!assignable.includes(order.status)) {
            throw new common_1.BadRequestException(order.status === 'placed'
                ? 'Accept this order first, then assign a delivery partner'
                : `Cannot assign a delivery partner while the order is "${order.status}"`);
        }
        const [partner] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, partnerId)).limit(1);
        if (!partner)
            throw new common_1.NotFoundException('Delivery partner not found');
        if (!partner.isOnline)
            throw new common_1.BadRequestException('This delivery partner is offline');
        if (order.deliveryPartnerId === partnerId) {
            throw new common_1.BadRequestException('This order is already assigned to that delivery partner');
        }
        const open = await this.db
            .select()
            .from(schema_1.deliveryAssignments)
            .where((0, drizzle_orm_1.and)(type === 'grocery' ? (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.groceryOrderId, orderId) : (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.foodOrderId, orderId), (0, drizzle_orm_1.inArray)(schema_1.deliveryAssignments.outcome, ['pending', 'accepted'])));
        for (const a of open) {
            this.jobQueue.cancel(a.id);
            await this.db
                .update(schema_1.deliveryAssignments)
                .set({ outcome: a.outcome === 'pending' ? 'timeout' : 'rejected' })
                .where((0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.id, a.id));
        }
        this.jobQueue.cancel(`retry-assignment:${orderId}`);
        const all = await this.db
            .select()
            .from(schema_1.deliveryAssignments)
            .where(type === 'grocery' ? (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.groceryOrderId, orderId) : (0, drizzle_orm_1.eq)(schema_1.deliveryAssignments.foodOrderId, orderId));
        await this.db.insert(schema_1.deliveryAssignments).values({
            ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
            deliveryPartnerId: partnerId,
            outcome: 'accepted',
            attemptNo: all.reduce((max, a) => Math.max(max, a.attemptNo), 0) + 1,
            slaDeadline: new Date(),
        });
        const inDelivery = ['delivery_assigned', 'picked_up', 'out_for_delivery'].includes(order.status);
        const [updated] = await this.db
            .update(table)
            .set({
            deliveryPartnerId: partnerId,
            deliveryOtp: order.deliveryOtp ?? String((0, crypto_1.randomInt)(0, 1_000_000)).padStart(6, '0'),
            ...(inDelivery ? {} : { status: 'delivery_assigned' }),
        })
            .where((0, drizzle_orm_1.eq)(table.id, orderId))
            .returning();
        if (!inDelivery) {
            await this.db.insert(schema_1.orderStatusHistory).values({
                ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
                status: 'delivery_assigned',
                actorRole: 'admin',
                changedBy: adminUserId,
            });
        }
        const orderCode = this.orderCode(orderId);
        this.notifications.notifyPush(partner.userId, 'assignment_offered', {
            title: `Delivery assigned to you - #${orderCode}`,
            body: `Admin assigned order #${orderCode} to you. Open it under your active deliveries.`,
            data: { type: 'order', id: orderId, orderType: type, status: updated.status },
        });
        if (!inDelivery) {
            this.notifications.notifyPush(updated.customerId, 'delivery_assigned', (0, delivery_assigned_1.deliveryAssignedCustomerPush)(orderCode, orderId, type));
        }
    }
    async completeDelivery(type, orderId, order, partnerUserId, actor) {
        const table = type === 'grocery' ? schema_1.groceryOrders : schema_1.foodOrders;
        const transitioned = await this.db
            .update(table)
            .set({ status: 'delivered' })
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(table.id, orderId), (0, drizzle_orm_1.ne)(table.status, 'delivered')))
            .returning({ id: table.id });
        if (!transitioned.length) {
            return;
        }
        await this.db.insert(schema_1.orderStatusHistory).values({
            ...(type === 'grocery' ? { groceryOrderId: orderId } : { foodOrderId: orderId }),
            status: 'delivered',
            actorRole: actor.role,
            changedBy: actor.userId,
        });
        await this.payments.markCodCollected(type, orderId);
        const settlement = await this.settlements.generateForDeliveredOrder(type, orderId);
        const orderCode = this.orderCode(orderId);
        this.notifications.notifyPush(order.customerId, 'delivered', (0, delivered_1.deliveredCustomerPush)(orderCode, orderId, type));
        const vendorUserId = await this.vendorUserIdForOrder(type, orderId);
        if (vendorUserId) {
            this.notifications.notifyPush(vendorUserId, 'delivered', (0, delivered_1.deliveredVendorPush)(orderCode, orderId));
            if (settlement) {
                this.notifications.notifyEmail(vendorUserId, 'settlement_summary', (0, settlement_summary_1.settlementSummaryEmail)(`Order ${orderCode}`, order.subtotal, settlement.platformShare, settlement.vendorPayout));
            }
        }
        this.notifications.notifyPush(partnerUserId, 'delivered', (0, delivered_1.deliveredPartnerPush)(orderCode, settlement?.deliveryPayout ?? 0, orderId));
        this.notifications.notifyAllAdminsPush('delivered', (0, delivered_1.deliveredAdminPush)(orderCode, orderId, type, order.subtotal + order.deliveryFee));
        this.assignWaitingOrders().catch((e) => this.logger.error('Failed checking waiting orders after a delivery', e));
    }
    async listPartnersAdmin() {
        const rows = await this.db.select().from(schema_1.deliveryPartners);
        const userIds = rows.map((r) => r.userId);
        const userRows = userIds.length ? await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.inArray)(schema_1.users.id, userIds)) : [];
        const userMap = new Map(userRows.map((u) => [u.id, u]));
        const partnerIds = rows.map((r) => r.id);
        const [groceryDone, foodDone] = partnerIds.length
            ? await Promise.all([
                this.db.select({ id: schema_1.groceryOrders.id, partnerId: schema_1.groceryOrders.deliveryPartnerId }).from(schema_1.groceryOrders)
                    .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.groceryOrders.deliveryPartnerId, partnerIds), (0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'delivered'))),
                this.db.select({ id: schema_1.foodOrders.id, partnerId: schema_1.foodOrders.deliveryPartnerId }).from(schema_1.foodOrders)
                    .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.inArray)(schema_1.foodOrders.deliveryPartnerId, partnerIds), (0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'delivered'))),
            ])
            : [[], []];
        const deliveryCountById = new Map();
        const partnerByOrderId = new Map();
        for (const { id, partnerId } of [...groceryDone, ...foodDone]) {
            if (partnerId) {
                deliveryCountById.set(partnerId, (deliveryCountById.get(partnerId) ?? 0) + 1);
                partnerByOrderId.set(id, partnerId);
            }
        }
        const allOrderIds = Array.from(partnerByOrderId.keys());
        const settlementsRows = allOrderIds.length
            ? await this.db
                .select()
                .from(schema_1.settlements)
                .where((0, drizzle_orm_1.or)((0, drizzle_orm_1.inArray)(schema_1.settlements.groceryOrderId, allOrderIds), (0, drizzle_orm_1.inArray)(schema_1.settlements.foodOrderId, allOrderIds)))
            : [];
        const dayMs = 24 * 60 * 60 * 1000;
        const todayEarningsById = new Map();
        for (const s of settlementsRows) {
            const orderId = s.groceryOrderId ?? s.foodOrderId;
            const partnerId = orderId ? partnerByOrderId.get(orderId) : null;
            if (partnerId && Date.now() - s.createdAt.getTime() < dayMs) {
                todayEarningsById.set(partnerId, (todayEarningsById.get(partnerId) ?? 0) + s.deliveryPayout);
            }
        }
        return rows.map((r) => {
            const u = userMap.get(r.userId);
            return {
                id: r.id,
                userId: r.userId,
                name: u?.name ?? `Rider +91 ${u?.phone ?? '••••'}`,
                phone: u?.phone ?? '',
                email: u?.email ?? '',
                vehicleType: r.vehicleType,
                kycStatus: r.kycStatus,
                online: r.isOnline,
                activity: u?.status === 'active' ? 'active' : 'inactive',
                zone: 'Main City / Rural Hub',
                todayEarnings: Math.round((todayEarningsById.get(r.id) ?? 0) * 100) / 100,
                totalDeliveries: deliveryCountById.get(r.id) ?? 0,
                createdAt: r.createdAt,
            };
        });
    }
    async getAdminPartner(id) {
        const [partner] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, id)).limit(1);
        if (!partner)
            throw new common_1.NotFoundException('Delivery partner not found');
        const [user] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, partner.userId)).limit(1);
        const docs = await this.db.select().from(schema_1.kycDocuments).where((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, partner.userId));
        const [groceryDone, foodDone] = await Promise.all([
            this.db.select({ id: schema_1.groceryOrders.id }).from(schema_1.groceryOrders)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.groceryOrders.deliveryPartnerId, partner.id), (0, drizzle_orm_1.eq)(schema_1.groceryOrders.status, 'delivered'))),
            this.db.select({ id: schema_1.foodOrders.id }).from(schema_1.foodOrders)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.foodOrders.deliveryPartnerId, partner.id), (0, drizzle_orm_1.eq)(schema_1.foodOrders.status, 'delivered'))),
        ]);
        const totalDeliveries = groceryDone.length + foodDone.length;
        const allOrderIds = [...groceryDone.map((o) => o.id), ...foodDone.map((o) => o.id)];
        const settlementsRows = allOrderIds.length
            ? await this.db
                .select()
                .from(schema_1.settlements)
                .where((0, drizzle_orm_1.or)((0, drizzle_orm_1.inArray)(schema_1.settlements.groceryOrderId, allOrderIds), (0, drizzle_orm_1.inArray)(schema_1.settlements.foodOrderId, allOrderIds)))
            : [];
        const dayMs = 24 * 60 * 60 * 1000;
        const todayEarnings = settlementsRows
            .filter((s) => Date.now() - s.createdAt.getTime() < dayMs)
            .reduce((sum, s) => sum + s.deliveryPayout, 0);
        return {
            id: partner.id,
            userId: partner.userId,
            name: user?.name ?? `Rider +91 ${user?.phone ?? '••••'}`,
            phone: user?.phone ?? '',
            email: user?.email ?? '',
            vehicleType: partner.vehicleType,
            kycStatus: partner.kycStatus,
            online: partner.isOnline,
            activity: user?.status === 'active' ? 'active' : 'inactive',
            zone: 'Main City / Rural Hub',
            kycDocuments: docs,
            todayEarnings: Math.round(todayEarnings * 100) / 100,
            totalDeliveries,
            createdAt: partner.createdAt,
        };
    }
    async createAdminPartner(dto) {
        const phone = dto.phone.trim();
        const email = dto.email && dto.email.trim() ? dto.email.trim().toLowerCase() : null;
        let [user] = await this.db
            .select()
            .from(schema_1.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.users.phone, phone), (0, drizzle_orm_1.eq)(schema_1.users.role, 'delivery_partner'), (0, drizzle_orm_1.eq)(schema_1.users.status, 'active')))
            .limit(1);
        if (!user) {
            [user] = await this.db
                .insert(schema_1.users)
                .values({
                phone,
                email,
                role: 'delivery_partner',
                status: 'active',
            })
                .returning();
        }
        else {
            if (email && !user.email) {
                await this.db.update(schema_1.users).set({ email }).where((0, drizzle_orm_1.eq)(schema_1.users.id, user.id));
            }
            const [existingPartner] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.userId, user.id)).limit(1);
            if (existingPartner) {
                throw new common_1.BadRequestException(`A delivery partner profile already exists for phone ${phone}`);
            }
        }
        const kycStat = (dto.kycStatus === 'verified' || dto.kycStatus === 'rejected') ? dto.kycStatus : 'pending';
        const [partner] = await this.db
            .insert(schema_1.deliveryPartners)
            .values({
            userId: user.id,
            vehicleType: dto.vehicleType,
            kycStatus: kycStat,
            isOnline: true,
            currentLat: 24.924,
            currentLng: 76.283,
        })
            .returning();
        if (email) {
            try {
                this.notifications.sendWelcomePartnerEmail({
                    id: user.id,
                    name: dto.name || `Rider +91 ${dto.phone}`,
                    email,
                    phone: dto.phone,
                    vehicleType: dto.vehicleType,
                });
            }
            catch (err) {
                console.error('[DeliveryService] Failed to queue welcome partner email:', err);
            }
        }
        return { ...partner, name: dto.name, phone: dto.phone, email };
    }
    async updateAdminPartner(id, dto) {
        const [p] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, id)).limit(1);
        if (!p)
            throw new common_1.NotFoundException('Delivery partner not found');
        const updateFields = {};
        if (dto.vehicleType !== undefined)
            updateFields.vehicleType = dto.vehicleType;
        if (dto.kycStatus !== undefined && dto.kycStatus !== 'unverified')
            updateFields.kycStatus = dto.kycStatus;
        if (dto.isAvailable !== undefined)
            updateFields.isOnline = dto.isAvailable;
        let updated = p;
        if (Object.keys(updateFields).length > 0) {
            [updated] = await this.db.update(schema_1.deliveryPartners).set(updateFields).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, id)).returning();
        }
        if (dto.phone || dto.email || dto.status) {
            await this.db
                .update(schema_1.users)
                .set({
                phone: dto.phone || undefined,
                email: dto.email || undefined,
                status: dto.status || undefined,
            })
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, p.userId));
        }
        return updated;
    }
    async deleteAdminPartner(id) {
        const [p] = await this.db.select().from(schema_1.deliveryPartners).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, id)).limit(1);
        if (!p)
            throw new common_1.NotFoundException('Delivery partner not found');
        await this.db.delete(schema_1.kycDocuments).where((0, drizzle_orm_1.eq)(schema_1.kycDocuments.userId, p.userId));
        await this.db
            .update(schema_1.authTokens)
            .set({ revokedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.authTokens.userId, p.userId));
        try {
            await this.db.delete(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, p.userId));
        }
        catch {
            await this.db.update(schema_1.deliveryPartners).set({ isOnline: false }).where((0, drizzle_orm_1.eq)(schema_1.deliveryPartners.id, id));
            await this.db
                .update(schema_1.users)
                .set({ status: 'suspended', phone: null, email: null, name: null })
                .where((0, drizzle_orm_1.eq)(schema_1.users.id, p.userId));
        }
        return { success: true, message: `Delivery partner ${id} deleted successfully.` };
    }
    async listPartnersBasic() {
        return this.listPartnersAdmin();
    }
    async reportNotHandedOver(userId, type, orderId, reason) {
        const partner = await this.requirePartner(userId);
        const order = await this.requireOwnActiveOrder(type, orderId, partner.id);
        const [customer] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, order.customerId)).limit(1);
        const [partnerUser] = await this.db.select().from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.id, partner.userId)).limit(1);
        const [address] = await this.db.select().from(schema_1.addresses).where((0, drizzle_orm_1.eq)(schema_1.addresses.id, order.deliveryAddressId)).limit(1);
        const orderCode = this.orderCode(orderId);
        const formattedAddr = address?.formattedAddress || '';
        const pinMatch = formattedAddr.match(/\b\d{6}\b/);
        const pincode = pinMatch ? pinMatch[0] : '325601';
        const escalation = await this.areaManagerService.dispatchHandoverEscalation({
            orderCode,
            orderType: type,
            customerName: customer?.name || undefined,
            customerPhone: customer?.phone || undefined,
            riderName: partnerUser?.name || undefined,
            riderPhone: partnerUser?.phone || undefined,
            address: formattedAddr || undefined,
            pincode,
            reason: reason || 'Customer not reachable / Handover incomplete',
            reportedAt: new Date(),
        });
        return {
            success: true,
            message: 'Escalation email sent to Area Manager',
            escalation,
        };
    }
};
exports.DeliveryService = DeliveryService;
exports.DeliveryService = DeliveryService = DeliveryService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DRIZZLE)),
    __metadata("design:paramtypes", [Object, job_queue_service_1.JobQueueService,
        payment_service_1.PaymentService,
        notification_service_1.NotificationService,
        settlement_service_1.SettlementService,
        area_manager_service_1.AreaManagerService,
        rider_payout_service_1.RiderPayoutService])
], DeliveryService);
//# sourceMappingURL=delivery.service.js.map