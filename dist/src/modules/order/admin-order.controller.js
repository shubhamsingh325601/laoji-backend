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
exports.AdminOrderController = void 0;
const common_1 = require("@nestjs/common");
const jwt_auth_guard_1 = require("../auth/guards/jwt-auth.guard");
const roles_guard_1 = require("../../common/guards/roles.guard");
const roles_decorator_1 = require("../../common/decorators/roles.decorator");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
const order_service_1 = require("./order.service");
const change_order_vendor_dto_1 = require("./dto/change-order-vendor.dto");
const admin_order_actions_dto_1 = require("./dto/admin-order-actions.dto");
const admin_create_order_dto_1 = require("./dto/admin-create-order.dto");
let AdminOrderController = class AdminOrderController {
    orders;
    constructor(orders) {
        this.orders = orders;
    }
    listAll(includeUnpaid, page, limit) {
        const pageNum = page ? parseInt(page, 10) : undefined;
        const limitNum = limit ? parseInt(limit, 10) : undefined;
        return this.orders.listAllOrdersForAdmin({
            includeUnpaid: includeUnpaid === 'true',
            page: pageNum && pageNum > 0 ? pageNum : undefined,
            limit: limitNum && limitNum > 0 ? limitNum : undefined,
        });
    }
    customerAddresses(customerId) {
        return this.orders.listCustomerAddressesForAdmin(customerId);
    }
    createGrocery(user, dto) {
        const { customerId, paymentMethod, ...order } = dto;
        return this.orders.createOrderForCustomer(user.sub, 'grocery', customerId, order, paymentMethod);
    }
    createFood(user, dto) {
        const { customerId, paymentMethod, ...order } = dto;
        return this.orders.createOrderForCustomer(user.sub, 'food', customerId, order, paymentMethod);
    }
    timeline(type, id) {
        return this.orders.getOrderTimelineForAdmin(type, id);
    }
    accept(user, type, id) {
        return this.orders.acceptOrderByAdmin(user.sub, type, id);
    }
    cancel(user, type, id) {
        return this.orders.cancelOrder(user.sub, type, id);
    }
    setStatus(user, type, id, dto) {
        return this.orders.setOrderStatusByAdmin(user.sub, type, id, dto.status);
    }
    assignPartner(user, type, id, dto) {
        return this.orders.assignPartnerByAdmin(user.sub, type, id, dto.partnerId);
    }
    restore(user, type, id) {
        return this.orders.restoreOrder(user.sub, type, id);
    }
    changeVendor(user, type, id, dto) {
        return this.orders.changeOrderVendor(user.sub, type, id, dto);
    }
    deleteOrder(user, type, id) {
        return this.orders.deleteOrderByAdmin(user.sub, type, id);
    }
    deleteOrderWithoutType(user, id) {
        return this.orders.deleteOrderById(user.sub, id);
    }
};
exports.AdminOrderController = AdminOrderController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, common_1.Query)('includeUnpaid')),
    __param(1, (0, common_1.Query)('page')),
    __param(2, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "listAll", null);
__decorate([
    (0, common_1.Get)('customers/:customerId/addresses'),
    __param(0, (0, common_1.Param)('customerId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "customerAddresses", null);
__decorate([
    (0, common_1.Post)('grocery'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, admin_create_order_dto_1.AdminCreateGroceryOrderDto]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "createGrocery", null);
__decorate([
    (0, common_1.Post)('food'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, admin_create_order_dto_1.AdminCreateFoodOrderDto]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "createFood", null);
__decorate([
    (0, common_1.Get)(':type/:id'),
    __param(0, (0, common_1.Param)('type')),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "timeline", null);
__decorate([
    (0, common_1.Post)(':type/:id/accept'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('type')),
    __param(2, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "accept", null);
__decorate([
    (0, common_1.Post)(':type/:id/cancel'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('type')),
    __param(2, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "cancel", null);
__decorate([
    (0, common_1.Post)(':type/:id/status'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('type')),
    __param(2, (0, common_1.Param)('id')),
    __param(3, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, admin_order_actions_dto_1.AdminSetStatusDto]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "setStatus", null);
__decorate([
    (0, common_1.Post)(':type/:id/assign-partner'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('type')),
    __param(2, (0, common_1.Param)('id')),
    __param(3, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, admin_order_actions_dto_1.AdminAssignPartnerDto]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "assignPartner", null);
__decorate([
    (0, common_1.Post)(':type/:id/restore'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('type')),
    __param(2, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "restore", null);
__decorate([
    (0, common_1.Post)(':type/:id/change-vendor'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('type')),
    __param(2, (0, common_1.Param)('id')),
    __param(3, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, change_order_vendor_dto_1.ChangeOrderVendorDto]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "changeVendor", null);
__decorate([
    (0, common_1.Delete)(':type/:id'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('type')),
    __param(2, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "deleteOrder", null);
__decorate([
    (0, common_1.Delete)(':id'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], AdminOrderController.prototype, "deleteOrderWithoutType", null);
exports.AdminOrderController = AdminOrderController = __decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)('admin'),
    (0, common_1.Controller)('admin/orders'),
    __metadata("design:paramtypes", [order_service_1.OrderService])
], AdminOrderController);
//# sourceMappingURL=admin-order.controller.js.map