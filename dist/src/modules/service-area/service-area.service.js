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
exports.ServiceAreaService = exports.MAX_SERVICE_RADIUS_KM = exports.DEFAULT_SERVICE_RADIUS_KM = void 0;
exports.validateServiceArea = validateServiceArea;
exports.findCoveringArea = findCoveringArea;
const common_1 = require("@nestjs/common");
const drizzle_orm_1 = require("drizzle-orm");
const database_module_1 = require("../../config/database.module");
const schema_1 = require("../../../drizzle/schema");
const catalog_types_1 = require("../catalog/catalog.types");
exports.DEFAULT_SERVICE_RADIUS_KM = 10;
exports.MAX_SERVICE_RADIUS_KM = 100;
function validateServiceArea(input, partial = false) {
    const i = (input ?? {});
    const out = {};
    if (!partial || i.name !== undefined) {
        const name = typeof i.name === 'string' ? i.name.trim() : '';
        if (!name)
            throw new common_1.BadRequestException('Give the area a name');
        out.name = name.slice(0, 120);
    }
    if (!partial || i.centerLat !== undefined) {
        const lat = Number(i.centerLat);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90)
            throw new common_1.BadRequestException('Latitude must be between -90 and 90');
        out.centerLat = lat;
    }
    if (!partial || i.centerLng !== undefined) {
        const lng = Number(i.centerLng);
        if (!Number.isFinite(lng) || lng < -180 || lng > 180)
            throw new common_1.BadRequestException('Longitude must be between -180 and 180');
        out.centerLng = lng;
    }
    if (!partial || i.radiusKm !== undefined) {
        const radius = i.radiusKm === undefined ? exports.DEFAULT_SERVICE_RADIUS_KM : Number(i.radiusKm);
        if (!Number.isFinite(radius) || radius <= 0 || radius > exports.MAX_SERVICE_RADIUS_KM) {
            throw new common_1.BadRequestException(`Coverage radius must be more than 0 and at most ${exports.MAX_SERVICE_RADIUS_KM} km`);
        }
        out.radiusKm = Math.round(radius * 100) / 100;
    }
    if (!partial || i.isActive !== undefined) {
        if (i.isActive !== undefined && typeof i.isActive !== 'boolean')
            throw new common_1.BadRequestException('"isActive" must be true or false');
        out.isActive = i.isActive ?? true;
    }
    return out;
}
function findCoveringArea(areas, lat, lng) {
    let best = null;
    let bestDistance = Infinity;
    for (const a of areas) {
        const distance = (0, catalog_types_1.haversineKm)(a.centerLat, a.centerLng, lat, lng);
        if (distance <= a.radiusKm && distance < bestDistance) {
            best = a;
            bestDistance = distance;
        }
    }
    return best;
}
function toRow(r) {
    return { id: r.id, name: r.name, centerLat: r.centerLat, centerLng: r.centerLng, radiusKm: r.radiusKm, isActive: r.isActive };
}
let ServiceAreaService = class ServiceAreaService {
    db;
    constructor(db) {
        this.db = db;
    }
    async list(onlyActive = false) {
        const rows = await this.db.select().from(schema_1.serviceAreas).orderBy((0, drizzle_orm_1.asc)(schema_1.serviceAreas.name));
        return rows.filter((r) => !onlyActive || r.isActive).map(toRow);
    }
    async create(input) {
        const v = validateServiceArea(input);
        const [row] = await this.db.insert(schema_1.serviceAreas).values(v).returning();
        return toRow(row);
    }
    async update(id, input) {
        const v = validateServiceArea(input, true);
        const [row] = await this.db
            .update(schema_1.serviceAreas)
            .set({ ...v, updatedAt: new Date() })
            .where((0, drizzle_orm_1.eq)(schema_1.serviceAreas.id, id))
            .returning();
        if (!row)
            throw new common_1.NotFoundException('Service area not found');
        return toRow(row);
    }
    async remove(id) {
        const deleted = await this.db.delete(schema_1.serviceAreas).where((0, drizzle_orm_1.eq)(schema_1.serviceAreas.id, id)).returning({ id: schema_1.serviceAreas.id });
        if (!deleted.length)
            throw new common_1.NotFoundException('Service area not found');
        return { ok: true };
    }
    async applyRadiusToVendors(id) {
        const [area] = await this.db.select().from(schema_1.serviceAreas).where((0, drizzle_orm_1.eq)(schema_1.serviceAreas.id, id)).limit(1);
        if (!area)
            throw new common_1.NotFoundException('Service area not found');
        const all = await this.db
            .select({ id: schema_1.vendors.id, lat: schema_1.vendors.pickupLat, lng: schema_1.vendors.pickupLng, radius: schema_1.vendors.radiusKm })
            .from(schema_1.vendors);
        const ids = all
            .filter((v) => (0, catalog_types_1.haversineKm)(area.centerLat, area.centerLng, v.lat, v.lng) <= area.radiusKm && v.radius !== area.radiusKm)
            .map((v) => v.id);
        if (ids.length)
            await this.db.update(schema_1.vendors).set({ radiusKm: area.radiusKm }).where((0, drizzle_orm_1.inArray)(schema_1.vendors.id, ids));
        return { updated: ids.length, radiusKm: area.radiusKm };
    }
    async coverage(lat, lng) {
        const areas = await this.list(true);
        return { configured: areas.length > 0, area: findCoveringArea(areas, lat, lng) };
    }
    async assertCovered(lat, lng) {
        const areas = await this.list(true);
        if (!areas.length)
            return null;
        const area = findCoveringArea(areas, lat, lng);
        if (area)
            return area;
        const nearest = areas
            .map((a) => ({ a, d: (0, catalog_types_1.haversineKm)(a.centerLat, a.centerLng, lat, lng) }))
            .sort((x, y) => x.d - y.d)[0];
        throw new common_1.BadRequestException(`We don't deliver to this address yet. It is ${(0, catalog_types_1.roundKm)(nearest.d)} km from ${nearest.a.name}, and we serve within ${nearest.a.radiusKm} km.`);
    }
};
exports.ServiceAreaService = ServiceAreaService;
exports.ServiceAreaService = ServiceAreaService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DRIZZLE)),
    __metadata("design:paramtypes", [Object])
], ServiceAreaService);
//# sourceMappingURL=service-area.service.js.map