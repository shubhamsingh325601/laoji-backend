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
exports.AdminServiceAreaController = exports.PublicServiceAreaController = void 0;
const common_1 = require("@nestjs/common");
const response_cache_interceptor_1 = require("../../common/cache/response-cache.interceptor");
const jwt_auth_guard_1 = require("../auth/guards/jwt-auth.guard");
const roles_guard_1 = require("../../common/guards/roles.guard");
const roles_decorator_1 = require("../../common/decorators/roles.decorator");
const service_area_service_1 = require("./service-area.service");
let PublicServiceAreaController = class PublicServiceAreaController {
    areas;
    constructor(areas) {
        this.areas = areas;
    }
    async list() {
        return { areas: await this.areas.list(true) };
    }
};
exports.PublicServiceAreaController = PublicServiceAreaController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], PublicServiceAreaController.prototype, "list", null);
exports.PublicServiceAreaController = PublicServiceAreaController = __decorate([
    (0, common_1.UseInterceptors)(response_cache_interceptor_1.ResponseCacheInterceptor),
    (0, common_1.Controller)('service-areas'),
    __metadata("design:paramtypes", [service_area_service_1.ServiceAreaService])
], PublicServiceAreaController);
let AdminServiceAreaController = class AdminServiceAreaController {
    areas;
    constructor(areas) {
        this.areas = areas;
    }
    async list() {
        return { areas: await this.areas.list() };
    }
    create(body) {
        return this.areas.create(body);
    }
    update(id, body) {
        return this.areas.update(id, body);
    }
    remove(id) {
        return this.areas.remove(id);
    }
    applyToVendors(id) {
        return this.areas.applyRadiusToVendors(id);
    }
};
exports.AdminServiceAreaController = AdminServiceAreaController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminServiceAreaController.prototype, "list", null);
__decorate([
    (0, common_1.Post)(),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AdminServiceAreaController.prototype, "create", null);
__decorate([
    (0, common_1.Patch)(':id'),
    __param(0, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], AdminServiceAreaController.prototype, "update", null);
__decorate([
    (0, common_1.Delete)(':id'),
    __param(0, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], AdminServiceAreaController.prototype, "remove", null);
__decorate([
    (0, common_1.Post)(':id/apply-to-vendors'),
    __param(0, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], AdminServiceAreaController.prototype, "applyToVendors", null);
exports.AdminServiceAreaController = AdminServiceAreaController = __decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)('admin'),
    (0, common_1.Controller)('admin/service-areas'),
    __metadata("design:paramtypes", [service_area_service_1.ServiceAreaService])
], AdminServiceAreaController);
//# sourceMappingURL=service-area.controller.js.map