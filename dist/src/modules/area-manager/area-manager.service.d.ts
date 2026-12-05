import type { Db } from '../../config/database.module';
import { CreateAreaManagerDto } from './dto/create-area-manager.dto';
import { UpdateAreaManagerDto } from './dto/update-area-manager.dto';
import { CreateAreaBannerDto, UpdateAreaBannerDto } from './dto/area-banner.dto';
import { SendAreaPushDto } from './dto/area-push.dto';
import { NotificationService } from '../notification/notification.service';
import { HandoverEscalationParams } from '../notification/templates/email/handover-escalation';
export declare class AreaManagerService {
    private readonly db;
    private readonly notifications;
    private readonly logger;
    constructor(db: Db, notifications: NotificationService);
    findAll(search?: string): Promise<{
        id: string;
        name: string;
        email: string;
        phone: string;
        pincode: string;
        passwordHash: string | null;
        serviceAreaId: string | null;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
    }[]>;
    findOne(id: string): Promise<{
        id: string;
        name: string;
        email: string;
        phone: string;
        pincode: string;
        passwordHash: string | null;
        serviceAreaId: string | null;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
    }>;
    create(dto: CreateAreaManagerDto): Promise<{
        id: string;
        name: string;
        email: string;
        phone: string;
        pincode: string;
        passwordHash: string | null;
        serviceAreaId: string | null;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
    }>;
    update(id: string, dto: UpdateAreaManagerDto): Promise<{
        id: string;
        name: string;
        email: string;
        phone: string;
        pincode: string;
        passwordHash: string | null;
        serviceAreaId: string | null;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
    }>;
    delete(id: string): Promise<{
        success: boolean;
        message: string;
    }>;
    getManagerForUser(userId: string): Promise<{
        id: string;
        name: string;
        email: string;
        phone: string;
        pincode: string;
        passwordHash: string | null;
        serviceAreaId: string | null;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
    }>;
    private getCoveringServiceArea;
    getDashboardStats(userId: string, fromDate?: string, toDate?: string): Promise<{
        manager: {
            id: string;
            name: string;
            email: string;
            phone: string;
            pincode: string;
            zoneName: string;
        };
        filters: {
            fromDate: string;
            toDate: string;
            isDefaultToday: boolean;
        };
        stats: {
            activeVendors: number;
            closedVendors: number;
            totalVendors: number;
            activeDeliveryPartners: number;
            totalDeliveryPartners: number;
            totalOrders: number;
        };
        orders: {
            id: any;
            code: any;
            type: "grocery" | "food";
            status: any;
            vendorId: any;
            vendorName: any;
            total: any;
            subtotal: any;
            deliveryFee: any;
            paymentStatus: any;
            placedAt: any;
            deliveredAt: any;
        }[];
        vendors: {
            id: string;
            businessName: string;
            ownerName: string;
            phone: string;
            shopAddress: string | null;
            type: "grocery" | "restaurant" | "both";
            isOpen: boolean;
            showInApp: boolean;
            kycStatus: "pending" | "verified" | "rejected";
            radiusKm: number;
        }[];
    }>;
    getAreaVendors(userId: string): Promise<{
        id: string;
        businessName: string;
        ownerName: string;
        shopAddress: string | null;
        type: "grocery" | "restaurant" | "both";
        isOpen: boolean;
        showInApp: boolean;
        kycStatus: "pending" | "verified" | "rejected";
        radiusKm: number;
        pickupLat: number;
        pickupLng: number;
        createdAt: Date;
    }[]>;
    getAreaOrders(userId: string, fromDate?: string, toDate?: string): Promise<{
        id: any;
        code: any;
        type: "grocery" | "food";
        status: any;
        vendorId: any;
        vendorName: any;
        total: any;
        subtotal: any;
        deliveryFee: any;
        paymentStatus: any;
        placedAt: any;
        deliveredAt: any;
    }[]>;
    getAreaOrderDetail(userId: string, orderId: string, orderType: 'grocery' | 'food'): Promise<{
        id: string;
        code: string;
        type: string;
        status: "placed" | "vendor_accepted" | "preparing" | "ready" | "handed_over" | "delivery_assigned" | "picked_up" | "out_for_delivery" | "delivered" | "failed" | "cancelled";
        vendor: {
            id: string;
            businessName: string;
            shopAddress: string | null;
        } | null;
        total: number;
        subtotal: number;
        deliveryFee: number;
        paymentStatus: string;
        placedAt: Date;
        items: {
            id: string;
            productId: string;
            qty: number;
            unitPrice: number;
            total: number;
        }[];
        timeline: {
            status: "placed" | "vendor_accepted" | "preparing" | "ready" | "handed_over" | "delivery_assigned" | "picked_up" | "out_for_delivery" | "delivered" | "failed" | "cancelled";
            actorRole: "customer" | "vendor" | "delivery_partner" | "admin" | "system";
            changedAt: Date;
        }[];
        customerArea: string;
    } | {
        id: string;
        code: string;
        type: string;
        status: "placed" | "vendor_accepted" | "preparing" | "ready" | "handed_over" | "delivery_assigned" | "picked_up" | "out_for_delivery" | "delivered" | "failed" | "cancelled";
        vendor: {
            id: string;
            businessName: string;
            shopAddress: string;
        } | null;
        total: number;
        subtotal: number;
        deliveryFee: number;
        paymentStatus: string;
        placedAt: Date;
        items: {
            id: string;
            menuItemId: string;
            qty: number;
            unitPrice: number;
            total: number;
        }[];
        timeline: {
            status: "placed" | "vendor_accepted" | "preparing" | "ready" | "handed_over" | "delivery_assigned" | "picked_up" | "out_for_delivery" | "delivered" | "failed" | "cancelled";
            actorRole: "customer" | "vendor" | "delivery_partner" | "admin" | "system";
            changedAt: Date;
        }[];
        customerArea: string;
    }>;
    getAreaDeliveryPartners(userId: string): Promise<{
        id: string;
        userId: string;
        name: string;
        phone: string;
        vehicleType: string;
        vehicleNumber: string | null;
        vehicleModel: string | null;
        isOnline: boolean;
        kycStatus: "pending" | "verified" | "rejected";
        createdAt: Date;
    }[]>;
    getAreaHeroBanners(userId: string): Promise<{
        id: string;
        title: string;
        subtitle: string | null;
        imageUrl: string;
        link: string | null;
        placement: string;
        serviceAreaId: string | null;
        pincode: string | null;
        sortOrder: number;
        isActive: boolean;
        startsAt: Date | null;
        endsAt: Date | null;
        createdAt: Date;
    }[]>;
    createAreaHeroBanner(userId: string, dto: CreateAreaBannerDto): Promise<{
        id: string;
        pincode: string | null;
        link: string | null;
        serviceAreaId: string | null;
        isActive: boolean;
        createdAt: Date;
        imageUrl: string;
        sortOrder: number;
        title: string;
        subtitle: string | null;
        placement: string;
        startsAt: Date | null;
        endsAt: Date | null;
    }>;
    updateAreaHeroBanner(userId: string, bannerId: string, dto: UpdateAreaBannerDto): Promise<{
        id: string;
        title: string;
        subtitle: string | null;
        imageUrl: string;
        link: string | null;
        placement: string;
        serviceAreaId: string | null;
        pincode: string | null;
        sortOrder: number;
        isActive: boolean;
        startsAt: Date | null;
        endsAt: Date | null;
        createdAt: Date;
    }>;
    deleteAreaHeroBanner(userId: string, bannerId: string): Promise<{
        success: boolean;
        message: string;
    }>;
    sendAreaPushNotification(userId: string, dto: SendAreaPushDto): Promise<{
        success: boolean;
        target: "customer" | "vendor" | "delivery_partner";
        sentCount: number;
        pincode: string;
        message: string;
    }>;
    findManagerForPincode(pincode?: string): Promise<{
        id: string;
        name: string;
        email: string;
        phone: string;
        pincode: string;
        passwordHash: string | null;
        serviceAreaId: string | null;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
    }>;
    dispatchHandoverEscalation(params: HandoverEscalationParams): Promise<{
        sent: boolean;
        reason: string;
        manager?: undefined;
    } | {
        sent: boolean;
        manager: {
            id: string;
            name: string;
            email: string;
            phone: string;
            pincode: string;
        };
        reason?: undefined;
    }>;
    private isLocationInArea;
    private isPartnerInArea;
    private formatOrderWithoutCustomer;
}
