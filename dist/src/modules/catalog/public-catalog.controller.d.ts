import { CatalogService } from './catalog.service';
import { GrocerySizesService } from './grocery-sizes.service';
import { BusinessTypesService } from './business-types.service';
export declare class PublicCatalogController {
    private readonly catalog;
    private readonly grocerySizes;
    private readonly businessTypes;
    constructor(catalog: CatalogService, grocerySizes: GrocerySizesService, businessTypes: BusinessTypesService);
    businessTypesList(): Promise<import("./business-types.service").BusinessTypeItem[]>;
    homeTabsList(): Promise<import("./business-types.service").HomeTabItem[]>;
    features(): Promise<{
        grocerySizes: boolean;
    }>;
    mealsUnder99(lat?: string, lng?: string, page?: string, limit?: string): Promise<{
        items: {
            id: string;
            restaurantId: string;
            restaurantName: string;
            name: string;
            description: string;
            price: number;
            originalPrice: number | undefined;
            rating: number;
            image: string;
            isVeg: boolean;
            hasCustomizations: boolean;
            salesCount: number;
            openNow: boolean;
            servedNow: boolean;
        }[];
        page: number;
        limit: number;
        total: number;
        hasMore: boolean;
    }>;
    categories(): Promise<{
        id: string;
        parentId: string | null;
        name: string;
        imageUrl: string | null;
        businessType: string | null;
        ownerVendorId: string | null;
        templateCategoryId: string | null;
    }[]>;
    products(lat?: string, lng?: string, categoryId?: string): Promise<{
        categoryId: string;
        price: number;
        mrp: number | null;
        offerTag: string | null;
        inStock: boolean;
        restockEta: string | null;
        id: string;
        brand: string | null;
        name: string;
        status: "active" | "inactive";
        createdAt: Date;
        description: string | null;
        imageUrl: string | null;
        ownerVendorId: string | null;
        unit: string;
        size: string | null;
        wholesalePrice: number | null;
        sellingPrice: number | null;
        attributes: Record<string, string | number | boolean> | null;
        templateProductId: string | null;
        variantGroupId: string | null;
        variantLabel: string | null;
    }[]>;
    product(id: string, lat?: string, lng?: string): Promise<{
        categoryId: string;
        price: number | null;
        mrp: number | null;
        offerTag: string | null;
        inStock: boolean;
        restockEta: string | null;
        sizes: unknown;
        id: string;
        brand: string | null;
        name: string;
        description: string | null;
        unit: string;
        size: string | null;
        wholesalePrice: number | null;
        sellingPrice: number | null;
        imageUrl: string | null;
        attributes: Record<string, string | number | boolean> | null;
        status: "active" | "inactive";
        ownerVendorId: string | null;
        templateProductId: string | null;
        variantGroupId: string | null;
        variantLabel: string | null;
        createdAt: Date;
    }>;
    restaurants(lat?: string, lng?: string): Promise<{
        mealTimings: {
            label: string;
            slot: import("./meal-slots").MealSlot;
            start: string;
            end: string;
        }[];
        imageUrl: string | null;
        ratingAvg: number;
        ratingCount: number;
        isOpen: boolean;
        hasVeg: boolean;
        hasNonVeg: boolean;
        avgPrepTimeMinutes: number | null;
        businessHours: {
            day: number;
            isOpen: boolean;
            openTime: string;
            closeTime: string;
        }[] | null;
        type: "grocery" | "restaurant" | "both";
        displayOrder: number;
        distanceKm: number;
        id: string;
        vendorId: string;
        name: string;
        cuisineTags: string | null;
    }[]>;
    restaurant(id: string, lat?: string, lng?: string): Promise<{
        imageUrl: string | null;
        ratingAvg: number;
        ratingCount: number;
        isOpen: boolean;
        avgPrepTimeMinutes: number | null;
        businessHours: {
            day: number;
            isOpen: boolean;
            openTime: string;
            closeTime: string;
        }[] | null;
        menuCategories: {
            id: string;
            name: string;
            items: any[];
        }[];
        id: string;
        vendorId: string;
        name: string;
        cuisineTags: string | null;
        mealTimings: {
            slot: string;
            start: string;
            end: string;
        }[] | null;
    } | {
        menuCategories: {
            items: {
                price: number;
                originalPrice: number;
                mrp: number | null;
                offerTag: string | null;
                mealSlots: string[];
                servedNow: boolean;
                isAvailable: boolean;
                addons: {
                    id: string;
                    menuItemId: string;
                    name: string;
                    price: number;
                    isRequired: boolean;
                }[];
                variants: {
                    id: string;
                    menuItemId: string;
                    name: string;
                    priceDelta: number;
                    isDefault: boolean;
                }[];
                id: string;
                menuCategoryId: string;
                name: string;
                description: string | null;
                imageUrl: string | null;
                isVeg: boolean;
                commissionPct: number | null;
                commissionType: string;
                commissionFixed: number | null;
                prepTimeMinutes: number | null;
            }[];
            id: string;
            restaurantId: string;
            name: string;
            sortOrder: number;
        }[];
        distanceKm?: number | undefined;
        deliversToYou?: boolean | undefined;
        mealTimings: {
            label: string;
            slot: import("./meal-slots").MealSlot;
            start: string;
            end: string;
        }[];
        imageUrl: string | null;
        ratingAvg: number;
        ratingCount: number;
        isOpen: boolean;
        avgPrepTimeMinutes: number | null;
        businessHours: {
            day: number;
            isOpen: boolean;
            openTime: string;
            closeTime: string;
        }[] | null;
        id: string;
        vendorId: string;
        name: string;
        cuisineTags: string | null;
    }>;
    vendorListings(id: string): Promise<{
        id: string;
        itemType: "grocery" | "menu_item";
        productId?: string;
        name: string;
        description: string | null;
        category: string;
        categoryId?: string | null;
        price: number;
        originalPrice?: number;
        discountedPrice?: number;
        discountLabel?: string | null;
        unit: string;
        available: boolean;
        imageUrl: string | null;
        isVeg?: boolean;
        isCustomisable?: boolean;
        variants?: any[];
        addons?: any[];
        variantGroupId?: string | null;
        variantLabel?: string | null;
        sizes?: {
            listingId: string;
            productId: string;
            label: string;
            price: number;
            isAvailable: boolean;
        }[] | undefined;
    }[]>;
    search(lat?: string, lng?: string, q?: string): Promise<{
        products: {
            categoryId: string;
            price: number;
            mrp: number | null;
            offerTag: string | null;
            inStock: boolean;
            restockEta: string | null;
            id: string;
            brand: string | null;
            name: string;
            status: "active" | "inactive";
            createdAt: Date;
            description: string | null;
            imageUrl: string | null;
            ownerVendorId: string | null;
            unit: string;
            size: string | null;
            wholesalePrice: number | null;
            sellingPrice: number | null;
            attributes: Record<string, string | number | boolean> | null;
            templateProductId: string | null;
            variantGroupId: string | null;
            variantLabel: string | null;
        }[];
        restaurants: (Omit<{
            id: string;
            name: string;
            isOpen: boolean;
            imageUrl: string | null;
            vendorId: string;
            cuisineTags: string | null;
            ratingAvg: number;
            mealTimings: {
                slot: string;
                start: string;
                end: string;
            }[] | null;
        }, "mealTimings"> & {
            mealTimings: ReturnType<typeof import("./meal-slots").mealTimingsView>;
            businessHours: {
                day: number;
                isOpen: boolean;
                openTime: string;
                closeTime: string;
            }[] | null;
            distanceKm: number;
        })[];
        dishes: any[];
    }>;
}
