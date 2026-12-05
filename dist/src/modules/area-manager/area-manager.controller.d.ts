import type { JwtAccessPayload } from '../auth/auth.types';
import { AreaManagerService } from './area-manager.service';
import { CreateAreaBannerDto, UpdateAreaBannerDto } from './dto/area-banner.dto';
import { SendAreaPushDto } from './dto/area-push.dto';
export declare class AreaManagerController {
    private readonly areaManagerService;
    constructor(areaManagerService: AreaManagerService);
    getProfile(user: JwtAccessPayload): Promise<{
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
    getDashboard(user: JwtAccessPayload, from?: string, to?: string): Promise<{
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
    getVendors(user: JwtAccessPayload): Promise<{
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
    getOrders(user: JwtAccessPayload, from?: string, to?: string): Promise<{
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
    getOrderDetail(user: JwtAccessPayload, type: 'grocery' | 'food', id: string): Promise<{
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
    getDeliveryPartners(user: JwtAccessPayload): Promise<{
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
    getHeroBanners(user: JwtAccessPayload): Promise<{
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
    createHeroBanner(user: JwtAccessPayload, dto: CreateAreaBannerDto): Promise<{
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
    updateHeroBanner(user: JwtAccessPayload, id: string, dto: UpdateAreaBannerDto): Promise<{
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
    deleteHeroBanner(user: JwtAccessPayload, id: string): Promise<{
        success: boolean;
        message: string;
    }>;
    sendAreaPush(user: JwtAccessPayload, dto: SendAreaPushDto): Promise<{
        success: boolean;
        target: "customer" | "vendor" | "delivery_partner";
        sentCount: number;
        pincode: string;
        message: string;
    }>;
}
