export declare class CreateAdminVendorDto {
    businessName: string;
    ownerName: string;
    phone: string;
    email?: string;
    type?: 'grocery' | 'restaurant' | 'both';
    businessType?: string;
    businessTypes?: string[];
    shopAddress?: string;
    pickupLat?: number;
    pickupLng?: number;
    deliveryRadiusKm?: number;
    commissionPct?: number;
    commissionType?: 'percentage' | 'fixed';
    commissionFixed?: number | null;
    avgPrepTimeMinutes?: number | null;
    kycStatus?: 'unverified' | 'pending' | 'verified' | 'rejected';
    gstNumber?: string;
    aadhaarNumber?: string;
    bankAccount?: string;
    bankIfsc?: string;
    upiId?: string;
    showInApp?: boolean;
    displayOrder?: number;
    imageUrl?: string;
}
export declare class UpdateAdminVendorDto {
    businessName?: string;
    ownerName?: string;
    phone?: string;
    email?: string;
    type?: 'grocery' | 'restaurant' | 'both';
    businessType?: string;
    businessTypes?: string[];
    shopAddress?: string;
    pickupLat?: number;
    pickupLng?: number;
    deliveryRadiusKm?: number;
    commissionPct?: number;
    commissionType?: 'percentage' | 'fixed';
    commissionFixed?: number | null;
    avgPrepTimeMinutes?: number | null;
    cashbackPct?: number;
    discountPct?: number;
    minOrderValue?: number;
    maxDiscountCap?: number;
    kycStatus?: 'unverified' | 'pending' | 'verified' | 'rejected';
    activity?: 'active' | 'inactive';
    isOpen?: boolean;
    gstNumber?: string;
    aadhaarNumber?: string;
    bankAccount?: string;
    bankIfsc?: string;
    upiId?: string;
    showInApp?: boolean;
    displayOrder?: number;
    imageUrl?: string | null;
}
export declare class ReorderVendorItemDto {
    id: string;
    displayOrder: number;
}
export declare class ReorderVendorsDto {
    orders?: ReorderVendorItemDto[];
    vendorIds?: string[];
}
export declare class ResetAdminVendorPasswordDto {
    newPassword: string;
}
