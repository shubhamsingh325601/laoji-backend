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
exports.PublicCatalogController = void 0;
const common_1 = require("@nestjs/common");
const response_cache_interceptor_1 = require("../../common/cache/response-cache.interceptor");
const catalog_service_1 = require("./catalog.service");
const grocery_sizes_service_1 = require("./grocery-sizes.service");
const business_types_service_1 = require("./business-types.service");
function parseCoord(lat, lng) {
    let latNum = Number(lat);
    let lngNum = Number(lng);
    if (!lat || !lng || Number.isNaN(latNum) || Number.isNaN(lngNum) || (latNum === 0 && lngNum === 0)) {
        return { lat: 24.924, lng: 76.283 };
    }
    if (Math.abs(latNum - 16.705) < 0.05 && Math.abs(lngNum - 74.2433) < 0.05) {
        latNum = 24.924;
        lngNum = 76.283;
    }
    return { lat: latNum, lng: lngNum };
}
let PublicCatalogController = class PublicCatalogController {
    catalog;
    grocerySizes;
    businessTypes;
    constructor(catalog, grocerySizes, businessTypes) {
        this.catalog = catalog;
        this.grocerySizes = grocerySizes;
        this.businessTypes = businessTypes;
    }
    businessTypesList() {
        return this.businessTypes.getPublicBusinessTypes();
    }
    homeTabsList() {
        return this.businessTypes.getHomeTabs();
    }
    async features() {
        return { grocerySizes: await this.grocerySizes.isEnabled() };
    }
    mealsUnder99(lat, lng, page, limit) {
        const { lat: latNum, lng: lngNum } = parseCoord(lat, lng);
        const pageNum = Math.max(1, parseInt(page || '1', 10) || 1);
        const limitNum = Math.min(6, Math.max(1, parseInt(limit || '6', 10) || 6));
        return this.catalog.publicMealsUnder99(latNum, lngNum, pageNum, limitNum);
    }
    categories() {
        return this.catalog.listCustomerCategories();
    }
    products(lat, lng, categoryId) {
        const { lat: latNum, lng: lngNum } = parseCoord(lat, lng);
        return this.catalog.publicListProducts(latNum, lngNum, categoryId);
    }
    product(id, lat, lng) {
        const { lat: latNum, lng: lngNum } = parseCoord(lat, lng);
        return this.catalog.publicGetProduct(id, latNum, lngNum);
    }
    restaurants(lat, lng) {
        const { lat: latNum, lng: lngNum } = parseCoord(lat, lng);
        return this.catalog.publicListRestaurants(latNum, lngNum);
    }
    restaurant(id, lat, lng) {
        return this.catalog.publicGetRestaurant(id, lat && lng ? parseCoord(lat, lng) : undefined);
    }
    vendorListings(id) {
        return this.catalog.publicVendorListings(id);
    }
    search(lat, lng, q) {
        const { lat: latNum, lng: lngNum } = parseCoord(lat, lng);
        return this.catalog.publicSearch(latNum, lngNum, q ?? '');
    }
};
exports.PublicCatalogController = PublicCatalogController;
__decorate([
    (0, common_1.Get)('business-types'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "businessTypesList", null);
__decorate([
    (0, common_1.Get)('home-tabs'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "homeTabsList", null);
__decorate([
    (0, common_1.Get)('features'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], PublicCatalogController.prototype, "features", null);
__decorate([
    (0, common_1.Get)('meals-under-99'),
    __param(0, (0, common_1.Query)('lat')),
    __param(1, (0, common_1.Query)('lng')),
    __param(2, (0, common_1.Query)('page')),
    __param(3, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String]),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "mealsUnder99", null);
__decorate([
    (0, common_1.Get)('categories'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "categories", null);
__decorate([
    (0, common_1.Get)('products'),
    __param(0, (0, common_1.Query)('lat')),
    __param(1, (0, common_1.Query)('lng')),
    __param(2, (0, common_1.Query)('categoryId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "products", null);
__decorate([
    (0, common_1.Get)('products/:id'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Query)('lat')),
    __param(2, (0, common_1.Query)('lng')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "product", null);
__decorate([
    (0, common_1.Get)('restaurants'),
    __param(0, (0, common_1.Query)('lat')),
    __param(1, (0, common_1.Query)('lng')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "restaurants", null);
__decorate([
    (0, common_1.Get)('restaurants/:id'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Query)('lat')),
    __param(2, (0, common_1.Query)('lng')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "restaurant", null);
__decorate([
    (0, common_1.Get)('vendors/:id/listings'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "vendorListings", null);
__decorate([
    (0, common_1.Get)('search'),
    __param(0, (0, common_1.Query)('lat')),
    __param(1, (0, common_1.Query)('lng')),
    __param(2, (0, common_1.Query)('q')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", void 0)
], PublicCatalogController.prototype, "search", null);
exports.PublicCatalogController = PublicCatalogController = __decorate([
    (0, common_1.UseInterceptors)(response_cache_interceptor_1.ResponseCacheInterceptor),
    (0, common_1.Controller)('catalog'),
    __metadata("design:paramtypes", [catalog_service_1.CatalogService,
        grocery_sizes_service_1.GrocerySizesService,
        business_types_service_1.BusinessTypesService])
], PublicCatalogController);
//# sourceMappingURL=public-catalog.controller.js.map