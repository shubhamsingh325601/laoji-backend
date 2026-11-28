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
exports.PricingService = exports.DEFAULT_PRICING_SETTINGS = void 0;
exports.validatePricingSettings = validatePricingSettings;
exports.validateMinOrderTiers = validateMinOrderTiers;
exports.minOrderForDistance = minOrderForDistance;
const common_1 = require("@nestjs/common");
const drizzle_orm_1 = require("drizzle-orm");
const database_module_1 = require("../../config/database.module");
const schema_1 = require("../../../drizzle/schema");
const new_customer_delivery_service_1 = require("./new-customer-delivery.service");
const revenue_config_service_1 = require("./revenue-config.service");
exports.DEFAULT_PRICING_SETTINGS = {
    outerZoneRadiusKm: 2,
    outerZoneFee: 15,
    longDistanceKm: 5,
    longDistanceFreeMin: 200,
};
const MAX_TIERS = 20;
function validatePricingSettings(input) {
    const i = (input ?? {});
    const num = (key, label, min, max) => {
        const n = Number(i[key]);
        if (!Number.isFinite(n) || n < min || n > max)
            throw new common_1.BadRequestException(`${label} must be between ${min} and ${max}`);
        return Math.round(n * 100) / 100;
    };
    return {
        outerZoneRadiusKm: num('outerZoneRadiusKm', 'Outer zone distance (km)', 0, 100),
        outerZoneFee: num('outerZoneFee', 'Outer zone fee', 0, 1000),
        longDistanceKm: num('longDistanceKm', 'Long distance (km)', 0, 100),
        longDistanceFreeMin: num('longDistanceFreeMin', 'Long distance free-delivery minimum', 0, 100000),
    };
}
function validateMinOrderTiers(tiers) {
    if (!Array.isArray(tiers) || tiers.length === 0)
        throw new common_1.BadRequestException('Add at least one distance band');
    if (tiers.length > MAX_TIERS)
        throw new common_1.BadRequestException(`At most ${MAX_TIERS} bands are allowed`);
    const out = tiers.map((t, i) => {
        const label = `Band ${i + 1}`;
        const fromKm = Number(t?.fromKm);
        const toKm = t?.toKm === null || t?.toKm === undefined ? null : Number(t.toKm);
        const minOrderAmount = Number(t?.minOrderAmount);
        if (!Number.isFinite(fromKm) || fromKm < 0)
            throw new common_1.BadRequestException(`${label}: "from" km must be 0 or more`);
        if (toKm !== null && (!Number.isFinite(toKm) || toKm <= fromKm)) {
            throw new common_1.BadRequestException(`${label}: "to" km must be greater than "from" km`);
        }
        if (!Number.isFinite(minOrderAmount) || minOrderAmount < 0) {
            throw new common_1.BadRequestException(`${label}: minimum order must be 0 or more`);
        }
        return { fromKm, toKm, minOrderAmount: Math.round(minOrderAmount * 100) / 100 };
    });
    if (out[0].fromKm !== 0)
        throw new common_1.BadRequestException('The first band must start at 0 km');
    out.forEach((band, i) => {
        const last = i === out.length - 1;
        if (last && band.toKm !== null)
            throw new common_1.BadRequestException('The last band must have no upper limit');
        if (!last) {
            if (band.toKm === null)
                throw new common_1.BadRequestException(`Band ${i + 1}: only the last band can have no upper limit`);
            if (out[i + 1].fromKm !== band.toKm) {
                throw new common_1.BadRequestException(`Band ${i + 2} must start at ${band.toKm} km, with no gaps or overlaps`);
            }
        }
    });
    return out;
}
function minOrderForDistance(tiers, distanceKm) {
    if (!tiers.length)
        return null;
    const sorted = [...tiers].sort((a, b) => a.fromKm - b.fromKm);
    const hit = sorted.find((t, i) => (i === 0 || distanceKm > t.fromKm) && (t.toKm === null || distanceKm <= t.toKm));
    return (hit ?? sorted[sorted.length - 1]).minOrderAmount;
}
let PricingService = class PricingService {
    db;
    newCustomerDelivery;
    revenueConfig;
    constructor(db, newCustomerDelivery, revenueConfig) {
        this.db = db;
        this.newCustomerDelivery = newCustomerDelivery;
        this.revenueConfig = revenueConfig;
    }
    async getSettings() {
        const [row] = await this.db.select().from(schema_1.pricingSettings).limit(1);
        return row
            ? {
                outerZoneRadiusKm: row.outerZoneRadiusKm,
                outerZoneFee: row.outerZoneFee,
                longDistanceKm: row.longDistanceKm,
                longDistanceFreeMin: row.longDistanceFreeMin,
            }
            : exports.DEFAULT_PRICING_SETTINGS;
    }
    async saveSettings(input) {
        const valid = validatePricingSettings(input);
        await this.db.transaction(async (tx) => {
            await tx.delete(schema_1.pricingSettings);
            await tx.insert(schema_1.pricingSettings).values(valid);
        });
        return valid;
    }
    async listMinOrderTiers() {
        const rows = await this.db.select().from(schema_1.deliveryMinOrderTiers).orderBy((0, drizzle_orm_1.asc)(schema_1.deliveryMinOrderTiers.fromKm));
        return rows.map((r) => ({ fromKm: r.fromKm, toKm: r.toKm, minOrderAmount: r.minOrderAmount }));
    }
    async replaceMinOrderTiers(tiers) {
        if (Array.isArray(tiers) && tiers.length === 0) {
            await this.db.delete(schema_1.deliveryMinOrderTiers);
            return [];
        }
        const valid = validateMinOrderTiers(tiers);
        await this.db.transaction(async (tx) => {
            await tx.delete(schema_1.deliveryMinOrderTiers);
            await tx.insert(schema_1.deliveryMinOrderTiers).values(valid);
        });
        return valid;
    }
    async minOrderValue(distanceKm, globalMin) {
        return minOrderForDistance(await this.listMinOrderTiers(), distanceKm) ?? globalMin;
    }
    async deliveryQuote(args) {
        const { distanceKm, subtotal } = args;
        const settings = await this.getSettings();
        let revenue = args.revenue;
        if (distanceKm > settings.longDistanceKm) {
            revenue = { ...revenue, freeDeliveryThreshold: Math.max(revenue.freeDeliveryThreshold, settings.longDistanceFreeMin) };
        }
        const freeDeliveryThreshold = await this.newCustomerDelivery.freeDeliveryThreshold(distanceKm, revenue.freeDeliveryThreshold);
        const minOrderValue = await this.minOrderValue(distanceKm, revenue.minOrderValue);
        revenue = { ...revenue, freeDeliveryThreshold, minOrderValue };
        let baseFee = 0;
        if (!args.offerApplied && subtotal < freeDeliveryThreshold) {
            baseFee =
                (await this.newCustomerDelivery.feeForDistance(distanceKm)) ??
                    this.revenueConfig.calculateDeliveryFee(revenue, subtotal, distanceKm);
        }
        const deliveryFee = args.outerZone && baseFee > 0 ? settings.outerZoneFee : baseFee;
        return { revenue, minOrderValue, freeDeliveryThreshold, baseFee, deliveryFee };
    }
    async preview(distanceKm, subtotal, outerZone) {
        if (!Number.isFinite(distanceKm) || distanceKm < 0 || !Number.isFinite(subtotal) || subtotal < 0) {
            throw new common_1.BadRequestException('Distance and order amount must be 0 or more');
        }
        const revenue = await this.revenueConfig.resolve('', null);
        const q = await this.deliveryQuote({ revenue, distanceKm, subtotal, outerZone, offerApplied: false });
        return {
            distanceKm,
            subtotal,
            outerZone,
            minOrderValue: q.minOrderValue,
            belowMinimum: subtotal < q.minOrderValue,
            freeDeliveryThreshold: q.freeDeliveryThreshold,
            deliveryFee: q.deliveryFee,
            total: subtotal + q.deliveryFee,
        };
    }
};
exports.PricingService = PricingService;
exports.PricingService = PricingService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DRIZZLE)),
    __metadata("design:paramtypes", [Object, new_customer_delivery_service_1.NewCustomerDeliveryService,
        revenue_config_service_1.RevenueConfigService])
], PricingService);
//# sourceMappingURL=pricing.service.js.map