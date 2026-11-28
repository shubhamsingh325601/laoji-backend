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
exports.AdminSplashController = exports.PublicSplashController = void 0;
const common_1 = require("@nestjs/common");
const response_cache_interceptor_1 = require("../../common/cache/response-cache.interceptor");
const jwt_auth_guard_1 = require("../auth/guards/jwt-auth.guard");
const roles_guard_1 = require("../../common/guards/roles.guard");
const roles_decorator_1 = require("../../common/decorators/roles.decorator");
const splash_service_1 = require("./splash.service");
let PublicSplashController = class PublicSplashController {
    splash;
    constructor(splash) {
        this.splash = splash;
    }
    get(app = 'customer') {
        return this.splash.get((0, splash_service_1.assertSplashApp)(app));
    }
};
exports.PublicSplashController = PublicSplashController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, common_1.Query)('app')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PublicSplashController.prototype, "get", null);
exports.PublicSplashController = PublicSplashController = __decorate([
    (0, common_1.UseInterceptors)(response_cache_interceptor_1.ResponseCacheInterceptor),
    (0, common_1.Controller)('splash'),
    __metadata("design:paramtypes", [splash_service_1.SplashService])
], PublicSplashController);
let AdminSplashController = class AdminSplashController {
    splash;
    constructor(splash) {
        this.splash = splash;
    }
    async list() {
        return { splashes: await this.splash.listAll() };
    }
    save(app, body) {
        return this.splash.save((0, splash_service_1.assertSplashApp)(app), body);
    }
};
exports.AdminSplashController = AdminSplashController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminSplashController.prototype, "list", null);
__decorate([
    (0, common_1.Put)(':app'),
    __param(0, (0, common_1.Param)('app')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], AdminSplashController.prototype, "save", null);
exports.AdminSplashController = AdminSplashController = __decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)('admin'),
    (0, common_1.Controller)('admin/splash'),
    __metadata("design:paramtypes", [splash_service_1.SplashService])
], AdminSplashController);
//# sourceMappingURL=splash.controller.js.map