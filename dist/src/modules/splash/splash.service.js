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
exports.SplashService = exports.MAX_SPLASH_MS = exports.MIN_SPLASH_MS = exports.SPLASH_APPS = void 0;
exports.assertSplashApp = assertSplashApp;
exports.validateSplash = validateSplash;
const common_1 = require("@nestjs/common");
const drizzle_orm_1 = require("drizzle-orm");
const database_module_1 = require("../../config/database.module");
const schema_1 = require("../../../drizzle/schema");
exports.SPLASH_APPS = ['customer', 'vendor', 'rider'];
exports.MIN_SPLASH_MS = 1000;
exports.MAX_SPLASH_MS = 10000;
function assertSplashApp(app) {
    if (!exports.SPLASH_APPS.includes(app)) {
        throw new common_1.BadRequestException(`app must be one of: ${exports.SPLASH_APPS.join(', ')}`);
    }
    return app;
}
function validateSplash(input) {
    const i = (input ?? {});
    if (typeof i.enabled !== 'boolean')
        throw new common_1.BadRequestException('"enabled" must be true or false');
    if (typeof i.skippable !== 'boolean')
        throw new common_1.BadRequestException('"skippable" must be true or false');
    const durationMs = Number(i.durationMs);
    if (!Number.isFinite(durationMs) || durationMs < exports.MIN_SPLASH_MS || durationMs > exports.MAX_SPLASH_MS) {
        throw new common_1.BadRequestException(`Display time must be between ${exports.MIN_SPLASH_MS / 1000} and ${exports.MAX_SPLASH_MS / 1000} seconds`);
    }
    const imageUrl = typeof i.imageUrl === 'string' && i.imageUrl.trim() ? i.imageUrl.trim() : null;
    if (imageUrl && !/^https:\/\//i.test(imageUrl))
        throw new common_1.BadRequestException('Image must be an https URL');
    if (i.enabled && !imageUrl)
        throw new common_1.BadRequestException('Upload an image before turning the splash on');
    return { enabled: i.enabled, imageUrl, durationMs: Math.round(durationMs), skippable: i.skippable };
}
let SplashService = class SplashService {
    db;
    constructor(db) {
        this.db = db;
    }
    async get(app) {
        const [row] = await this.db.select().from(schema_1.splashSettings).where((0, drizzle_orm_1.eq)(schema_1.splashSettings.app, app)).limit(1);
        return row
            ? { app, configured: true, enabled: row.enabled, imageUrl: row.imageUrl, durationMs: row.durationMs, skippable: row.skippable }
            : { app, configured: false, enabled: false, imageUrl: null, durationMs: 2800, skippable: true };
    }
    listAll() {
        return Promise.all(exports.SPLASH_APPS.map((a) => this.get(a)));
    }
    async save(app, input) {
        const v = validateSplash(input);
        await this.db
            .insert(schema_1.splashSettings)
            .values({ app, ...v })
            .onConflictDoUpdate({ target: schema_1.splashSettings.app, set: { ...v, updatedAt: new Date() } });
        return this.get(app);
    }
};
exports.SplashService = SplashService;
exports.SplashService = SplashService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DRIZZLE)),
    __metadata("design:paramtypes", [Object])
], SplashService);
//# sourceMappingURL=splash.service.js.map