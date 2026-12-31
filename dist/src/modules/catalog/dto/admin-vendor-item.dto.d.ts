import { MenuItemAddonInput, MenuItemVariantInput } from './menu.dto';
export declare class BulkDeleteAdminVendorItemsDto {
    itemIds: string[];
}
export declare class GrocerySizeInput {
    listingId?: string;
    label: string;
    price: number;
    stockQty?: number;
    isAvailable?: boolean;
}
export declare class CreateAdminVendorItemDto {
    itemType?: 'grocery' | 'menu_item';
    name: string;
    description?: string;
    price: number;
    wholesalePrice?: number;
    unit?: string;
    imageUrl?: string;
    isAvailable?: boolean;
    isVeg?: boolean;
    categoryId?: string;
    stockQty?: number;
    commissionPct?: number | null;
    commissionType?: 'percentage' | 'fixed';
    commissionFixed?: number | null;
    prepTimeMinutes?: number | null;
    productId?: string;
    isCustomisable?: boolean;
    variants?: MenuItemVariantInput[];
    addons?: MenuItemAddonInput[];
    sizes?: GrocerySizeInput[];
}
export declare class UpdateAdminVendorItemDto {
    name?: string;
    description?: string;
    price?: number;
    wholesalePrice?: number;
    unit?: string;
    imageUrl?: string;
    isAvailable?: boolean;
    isVeg?: boolean;
    categoryId?: string;
    stockQty?: number;
    commissionPct?: number | null;
    commissionType?: 'percentage' | 'fixed';
    commissionFixed?: number | null;
    prepTimeMinutes?: number | null;
    isCustomisable?: boolean;
    variants?: MenuItemVariantInput[];
    addons?: MenuItemAddonInput[];
    sizes?: GrocerySizeInput[];
}
