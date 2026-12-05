"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SplashModule = void 0;
const common_1 = require("@nestjs/common");
const database_module_1 = require("../../config/database.module");
const response_cache_module_1 = require("../../common/cache/response-cache.module");
const splash_service_1 = require("./splash.service");
const splash_controller_1 = require("./splash.controller");
let SplashModule = class SplashModule {
};
exports.SplashModule = SplashModule;
exports.SplashModule = SplashModule = __decorate([
    (0, common_1.Module)({
        imports: [database_module_1.DatabaseModule, response_cache_module_1.ResponseCacheModule],
        controllers: [splash_controller_1.PublicSplashController, splash_controller_1.AdminSplashController],
        providers: [splash_service_1.SplashService],
    })
], SplashModule);
//# sourceMappingURL=splash.module.js.map