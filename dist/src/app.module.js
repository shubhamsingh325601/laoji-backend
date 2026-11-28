"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const throttler_1 = require("@nestjs/throttler");
const throttler_guard_1 = require("./common/guards/throttler.guard");
const config_module_1 = require("./config/config.module");
const database_module_1 = require("./config/database.module");
const health_module_1 = require("./modules/health/health.module");
const auth_module_1 = require("./modules/auth/auth.module");
const user_module_1 = require("./modules/user/user.module");
const customers_module_1 = require("./modules/customers/customers.module");
const uploads_module_1 = require("./modules/uploads/uploads.module");
const catalog_module_1 = require("./modules/catalog/catalog.module");
const allocation_module_1 = require("./modules/allocation/allocation.module");
const delivery_module_1 = require("./modules/delivery/delivery.module");
const payment_module_1 = require("./modules/payment/payment.module");
const notification_module_1 = require("./modules/notification/notification.module");
const revenue_module_1 = require("./modules/revenue/revenue.module");
const order_module_1 = require("./modules/order/order.module");
const dashboard_module_1 = require("./modules/dashboard/dashboard.module");
const area_manager_module_1 = require("./modules/area-manager/area-manager.module");
const coupon_module_1 = require("./modules/coupon/coupon.module");
const banner_module_1 = require("./modules/banner/banner.module");
const service_area_module_1 = require("./modules/service-area/service-area.module");
const splash_module_1 = require("./modules/splash/splash.module");
const home_tab_module_1 = require("./modules/home-tab/home-tab.module");
const vendor_discounts_module_1 = require("./modules/vendor-discounts/vendor-discounts.module");
const wallet_module_1 = require("./modules/wallet/wallet.module");
const http_exception_filter_1 = require("./common/filters/http-exception.filter");
const response_cache_module_1 = require("./common/cache/response-cache.module");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_module_1.AppConfigModule,
            database_module_1.DatabaseModule,
            response_cache_module_1.ResponseCacheModule,
            throttler_1.ThrottlerModule.forRoot({
                throttlers: [
                    { name: 'default', ttl: 60_000, limit: 100 },
                    { name: 'otpRequest', ttl: 60_000, limit: 3 },
                    { name: 'otpVerify', ttl: 60_000, limit: 10 },
                    { name: 'adminLogin', ttl: 60_000, limit: 10 },
                    { name: 'orderCreate', ttl: 60_000, limit: 10 },
                    { name: 'paymentInitiate', ttl: 60_000, limit: 10 },
                    { name: 'productSuggestion', ttl: 60_000, limit: 5 },
                    { name: 'supportContact', ttl: 60_000, limit: 5 },
                    { name: 'deliveryOtpVerify', ttl: 60_000, limit: 10 },
                    { name: 'customerLogin', ttl: 60_000, limit: 10 },
                    { name: 'vendorLogin', ttl: 60_000, limit: 10 },
                    { name: 'forgotPassword', ttl: 60_000, limit: 10 },
                    { name: 'changePassword', ttl: 60_000, limit: 10 },
                ],
            }),
            health_module_1.HealthModule,
            auth_module_1.AuthModule,
            user_module_1.UserModule,
            customers_module_1.CustomersModule,
            uploads_module_1.UploadsModule,
            catalog_module_1.CatalogModule,
            allocation_module_1.AllocationModule,
            delivery_module_1.DeliveryModule,
            payment_module_1.PaymentModule,
            notification_module_1.NotificationModule,
            revenue_module_1.RevenueModule,
            order_module_1.OrderModule,
            dashboard_module_1.DashboardModule,
            area_manager_module_1.AreaManagerModule,
            coupon_module_1.CouponModule,
            banner_module_1.BannerModule,
            service_area_module_1.ServiceAreaModule,
            splash_module_1.SplashModule,
            home_tab_module_1.HomeTabModule,
            vendor_discounts_module_1.VendorDiscountsModule,
            wallet_module_1.WalletModule,
        ],
        providers: [
            { provide: core_1.APP_GUARD, useClass: throttler_guard_1.AppThrottlerGuard },
            { provide: core_1.APP_FILTER, useClass: http_exception_filter_1.HttpExceptionFilter },
        ],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map