import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class SendAreaPushDto {
  @IsIn(['customer', 'vendor', 'delivery_partner'])
  target: 'customer' | 'vendor' | 'delivery_partner';

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  message: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  link?: string;
}
