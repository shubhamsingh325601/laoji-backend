import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RequestOtpDto } from './dto/request-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { AdminLoginDto } from './dto/admin-login.dto';
import { VendorLoginDto } from './dto/vendor-login.dto';
import { VendorRegisterDto } from './dto/vendor-register.dto';
import { CustomerLoginDto, CustomerRegisterDto } from './dto/customer-auth.dto';
import { PartnerLoginDto, PartnerRegisterDto } from './dto/partner-auth.dto';
import { ForgotPasswordRequestDto, ForgotPasswordResetDto } from './dto/forgot-password.dto';
import { CreatePasswordDto } from './dto/create-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtAccessPayload } from './auth.types';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Throttle({ otpRequest: { limit: 3, ttl: 60_000 } })
  @Post('otp/request')
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto.phone, dto.role);
  }

  @Throttle({ otpVerify: { limit: 10, ttl: 60_000 } })
  @Post('otp/verify')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(dto.phone, dto.role, dto.code, dto.deviceId);
  }

  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Throttle({ customerLogin: { limit: 10, ttl: 60_000 } })
  @Post('customer/login')
  customerLogin(@Body() dto: CustomerLoginDto) {
    return this.auth.customerLogin(dto.phone, dto.password, dto.deviceId);
  }

  @Throttle({ customerLogin: { limit: 10, ttl: 60_000 } })
  @Post('customer/register')
  customerRegister(@Body() dto: CustomerRegisterDto) {
    return this.auth.customerRegister(dto);
  }

  @Throttle({ partnerLogin: { limit: 10, ttl: 60_000 } })
  @Post('partner/login')
  partnerLogin(@Body() dto: PartnerLoginDto) {
    return this.auth.partnerLogin(dto.phone, dto.password, dto.deviceId);
  }

  @Throttle({ partnerLogin: { limit: 10, ttl: 60_000 } })
  @Post('delivery-partner/login')
  deliveryPartnerLogin(@Body() dto: PartnerLoginDto) {
    return this.auth.partnerLogin(dto.phone, dto.password, dto.deviceId);
  }

  @Throttle({ partnerLogin: { limit: 10, ttl: 60_000 } })
  @Post('partner/register')
  partnerRegister(@Body() dto: PartnerRegisterDto) {
    return this.auth.partnerRegister(dto);
  }

  @Throttle({ partnerLogin: { limit: 10, ttl: 60_000 } })
  @Post('delivery-partner/register')
  deliveryPartnerRegister(@Body() dto: PartnerRegisterDto) {
    return this.auth.partnerRegister(dto);
  }

  @Throttle({ adminLogin: { limit: 10, ttl: 60_000 } })
  @Post('admin/login')
  adminLogin(@Body() dto: AdminLoginDto) {
    return this.auth.adminLogin(dto.email, dto.password);
  }

  @Throttle({ adminLogin: { limit: 10, ttl: 60_000 } })
  @Post('area-manager/login')
  areaManagerLogin(@Body() dto: AdminLoginDto) {
    return this.auth.areaManagerLogin(dto.email, dto.password);
  }

  @Throttle({ vendorLogin: { limit: 10, ttl: 60_000 } })
  @Post('vendor/login')
  vendorLogin(@Body() dto: VendorLoginDto) {
    return this.auth.vendorLogin({ email: dto.email, phone: dto.phone }, dto.password, dto.deviceId);
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ changePassword: { limit: 5, ttl: 60_000 } })
  @Post('vendor/create-password')
  vendorCreatePassword(@CurrentUser() user: JwtAccessPayload, @Body() dto: CreatePasswordDto) {
    return this.auth.createPassword(user.sub, dto.newPassword);
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ changePassword: { limit: 5, ttl: 60_000 } })
  @Post('change-password')
  changePassword(@CurrentUser() user: JwtAccessPayload, @Body() dto: CreatePasswordDto) {
    return this.auth.createPassword(user.sub, dto.newPassword);
  }

  @Throttle({ vendorLogin: { limit: 10, ttl: 60_000 } })
  @Post('vendor/register')
  vendorRegister(@Body() dto: VendorRegisterDto) {
    return this.auth.vendorRegister(dto);
  }

  @Throttle({ forgotPassword: { limit: 5, ttl: 60_000 } })
  @Post('forgot-password/request')
  forgotPasswordRequest(@Body() dto: ForgotPasswordRequestDto) {
    return this.auth.requestForgotPassword(dto.email || dto.phone || '', dto.role ?? 'vendor');
  }

  @Throttle({ forgotPassword: { limit: 10, ttl: 60_000 } })
  @Post('forgot-password/reset')
  forgotPasswordReset(@Body() dto: ForgotPasswordResetDto) {
    return this.auth.resetPasswordWithOtp(dto.email || dto.phone || '', dto.code, dto.newPassword, dto.role ?? 'vendor');
  }
}
