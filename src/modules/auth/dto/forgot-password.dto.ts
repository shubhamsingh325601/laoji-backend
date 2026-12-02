import { IsIn, IsOptional, IsString, Length } from 'class-validator';

export class ForgotPasswordRequestDto {
  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsIn(['vendor', 'customer', 'delivery_partner', 'area_manager'])
  role?: 'vendor' | 'customer' | 'delivery_partner' | 'area_manager';
}

export class ForgotPasswordResetDto {
  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsString()
  @Length(4, 10)
  code: string;

  @IsString()
  @Length(4, 100, { message: 'Password must be at least 4 characters' })
  newPassword: string;

  @IsOptional()
  @IsIn(['vendor', 'customer', 'delivery_partner', 'area_manager'])
  role?: 'vendor' | 'customer' | 'delivery_partner' | 'area_manager';
}
