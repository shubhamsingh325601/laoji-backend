import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min, ValidateIf } from 'class-validator';

export class CreateAdminVendorDto {
  @IsString()
  @Length(2, 200)
  businessName: string;

  @IsString()
  @Length(2, 100)
  ownerName: string;

  @IsString()
  @Length(10, 15)
  phone: string;

  @IsOptional()
  @ValidateIf((o) => typeof o.email === 'string' && o.email.trim().length > 0)
  @IsEmail()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() ? value.trim() : undefined))
  email?: string;

  @IsOptional()
  @IsIn(['grocery', 'restaurant', 'both'])
  type?: 'grocery' | 'restaurant' | 'both';

  @IsOptional()
  @IsString()
  businessType?: string;

  @IsOptional()
  @IsArray()
  businessTypes?: string[];

  @IsOptional()
  @IsString()
  shopAddress?: string;

  @IsOptional()
  @IsNumber()
  pickupLat?: number;

  @IsOptional()
  @IsNumber()
  pickupLng?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.5)
  deliveryRadiusKm?: number;

  @IsOptional()
  @IsNumber()
  commissionPct?: number;

  @IsOptional()
  @IsIn(['percentage', 'fixed'])
  commissionType?: 'percentage' | 'fixed';

  @IsOptional()
  @ValidateIf((o) => o.commissionFixed !== null && o.commissionFixed !== undefined)
  @IsNumber()
  @Min(0)
  commissionFixed?: number | null;

  @IsOptional()
  @ValidateIf((o) => o.avgPrepTimeMinutes !== null && o.avgPrepTimeMinutes !== undefined)
  @IsInt()
  @Min(1)
  @Max(300)
  avgPrepTimeMinutes?: number | null;

  @IsOptional()
  @IsIn(['unverified', 'pending', 'verified', 'rejected'])
  kycStatus?: 'unverified' | 'pending' | 'verified' | 'rejected';

  @IsOptional()
  @IsString()
  gstNumber?: string;

  @IsOptional()
  @IsString()
  aadhaarNumber?: string;

  @IsOptional()
  @IsString()
  bankAccount?: string;

  @IsOptional()
  @IsString()
  bankIfsc?: string;

  @IsOptional()
  @IsString()
  upiId?: string;

  @IsOptional()
  @IsBoolean()
  showInApp?: boolean;

  @IsOptional()
  @IsNumber()
  displayOrder?: number;

  @IsOptional()
  @IsString()
  imageUrl?: string;
}

export class UpdateAdminVendorDto {
  @IsOptional()
  @IsString()
  businessName?: string;

  @IsOptional()
  @IsString()
  ownerName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @ValidateIf((o) => typeof o.email === 'string' && o.email.trim().length > 0)
  @IsEmail()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() ? value.trim() : undefined))
  email?: string;

  @IsOptional()
  @IsIn(['grocery', 'restaurant', 'both'])
  type?: 'grocery' | 'restaurant' | 'both';

  @IsOptional()
  @IsString()
  businessType?: string;

  @IsOptional()
  @IsArray()
  businessTypes?: string[];

  @IsOptional()
  @IsString()
  shopAddress?: string;

  // Pickup point correction; applied only when both are sent.
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  pickupLat?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  pickupLng?: number;

  @IsOptional()
  @IsNumber()
  deliveryRadiusKm?: number;

  @IsOptional()
  @IsNumber()
  commissionPct?: number;

  @IsOptional()
  @IsIn(['percentage', 'fixed'])
  commissionType?: 'percentage' | 'fixed';

  @IsOptional()
  @ValidateIf((o) => o.commissionFixed !== null && o.commissionFixed !== undefined)
  @IsNumber()
  @Min(0)
  commissionFixed?: number | null;

  @IsOptional()
  @ValidateIf((o) => o.avgPrepTimeMinutes !== null && o.avgPrepTimeMinutes !== undefined)
  @IsInt()
  @Min(1)
  @Max(300)
  avgPrepTimeMinutes?: number | null;

  @IsOptional()
  @IsNumber()
  cashbackPct?: number;

  @IsOptional()
  @IsNumber()
  discountPct?: number;

  @IsOptional()
  @IsNumber()
  minOrderValue?: number;

  @IsOptional()
  @IsNumber()
  maxDiscountCap?: number;

  @IsOptional()
  @IsIn(['unverified', 'pending', 'verified', 'rejected'])
  kycStatus?: 'unverified' | 'pending' | 'verified' | 'rejected';

  @IsOptional()
  @IsIn(['active', 'inactive'])
  activity?: 'active' | 'inactive';

  @IsOptional()
  @IsBoolean()
  isOpen?: boolean;

  @IsOptional()
  @IsString()
  gstNumber?: string;

  @IsOptional()
  @IsString()
  aadhaarNumber?: string;

  @IsOptional()
  @IsString()
  bankAccount?: string;

  @IsOptional()
  @IsString()
  bankIfsc?: string;

  @IsOptional()
  @IsString()
  upiId?: string;

  @IsOptional()
  @IsBoolean()
  showInApp?: boolean;

  @IsOptional()
  @IsNumber()
  displayOrder?: number;

  @IsOptional()
  @ValidateIf((o) => o.imageUrl !== null && o.imageUrl !== undefined)
  @IsString()
  imageUrl?: string | null;
}

export class ReorderVendorItemDto {
  @IsString()
  id: string;

  @IsNumber()
  displayOrder: number;
}

export class ReorderVendorsDto {
  @IsOptional()
  orders?: ReorderVendorItemDto[];

  @IsOptional()
  vendorIds?: string[];
}

export class ResetAdminVendorPasswordDto {
  @IsString()
  @Length(6, 100, { message: 'Password must be at least 6 characters' })
  newPassword: string;
}
