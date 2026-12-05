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
exports.AreaManagerController = void 0;
const common_1 = require("@nestjs/common");
const jwt_auth_guard_1 = require("../auth/guards/jwt-auth.guard");
const roles_guard_1 = require("../../common/guards/roles.guard");
const roles_decorator_1 = require("../../common/decorators/roles.decorator");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
const area_manager_service_1 = require("./area-manager.service");
const area_banner_dto_1 = require("./dto/area-banner.dto");
const area_push_dto_1 = require("./dto/area-push.dto");
let AreaManagerController = class AreaManagerController {
    areaManagerService;
    constructor(areaManagerService) {
        this.areaManagerService = areaManagerService;
    }
    getProfile(user) {
        return this.areaManagerService.getManagerForUser(user.sub);
    }
    getDashboard(user, from, to) {
        return this.areaManagerService.getDashboardStats(user.sub, from, to);
    }
    getVendors(user) {
        return this.areaManagerService.getAreaVendors(user.sub);
    }
    getOrders(user, from, to) {
        return this.areaManagerService.getAreaOrders(user.sub, from, to);
    }
    getOrderDetail(user, type, id) {
        return this.areaManagerService.getAreaOrderDetail(user.sub, id, type);
    }
    getDeliveryPartners(user) {
        return this.areaManagerService.getAreaDeliveryPartners(user.sub);
    }
    getHeroBanners(user) {
        return this.areaManagerService.getAreaHeroBanners(user.sub);
    }
    createHeroBanner(user, dto) {
        return this.areaManagerService.createAreaHeroBanner(user.sub, dto);
    }
    updateHeroBanner(user, id, dto) {
        return this.areaManagerService.updateAreaHeroBanner(user.sub, id, dto);
    }
    deleteHeroBanner(user, id) {
        return this.areaManagerService.deleteAreaHeroBanner(user.sub, id);
    }
    sendAreaPush(user, dto) {
        return this.areaManagerService.sendAreaPushNotification(user.sub, dto);
    }
};
exports.AreaManagerController = AreaManagerController;
__decorate([
    (0, common_1.Get)('profile'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "getProfile", null);
__decorate([
    (0, common_1.Get)('dashboard'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Query)('from')),
    __param(2, (0, common_1.Query)('to')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "getDashboard", null);
__decorate([
    (0, common_1.Get)('vendors'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "getVendors", null);
__decorate([
    (0, common_1.Get)('orders'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Query)('from')),
    __param(2, (0, common_1.Query)('to')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "getOrders", null);
__decorate([
    (0, common_1.Get)('orders/:type/:id'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('type')),
    __param(2, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "getOrderDetail", null);
__decorate([
    (0, common_1.Get)('delivery-partners'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "getDeliveryPartners", null);
__decorate([
    (0, common_1.Get)('banners'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "getHeroBanners", null);
__decorate([
    (0, common_1.Post)('banners'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, area_banner_dto_1.CreateAreaBannerDto]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "createHeroBanner", null);
__decorate([
    (0, common_1.Patch)('banners/:id'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, area_banner_dto_1.UpdateAreaBannerDto]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "updateHeroBanner", null);
__decorate([
    (0, common_1.Delete)('banners/:id'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "deleteHeroBanner", null);
__decorate([
    (0, common_1.Post)('notifications/send'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, area_push_dto_1.SendAreaPushDto]),
    __metadata("design:returntype", void 0)
], AreaManagerController.prototype, "sendAreaPush", null);
exports.AreaManagerController = AreaManagerController = __decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)('area_manager', 'admin'),
    (0, common_1.Controller)('area-manager'),
    __metadata("design:paramtypes", [area_manager_service_1.AreaManagerService])
], AreaManagerController);
//# sourceMappingURL=area-manager.controller.js.map