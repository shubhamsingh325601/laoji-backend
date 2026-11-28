import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtAccessPayload } from '../auth/auth.types';
import { PaymentService } from './payment.service';
import { ReconcilePaymentDto } from './dto/reconcile-payment.dto';
import { UpdatePaymentSettingsDto } from './dto/update-payment-settings.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/payments')
export class AdminPaymentController {
  constructor(private readonly payments: PaymentService) {}

  @Get('settings')
  getSettings() {
    return this.payments.getPaymentSettings();
  }

  @Patch('settings')
  updateSettings(@CurrentUser() user: JwtAccessPayload, @Body() dto: UpdatePaymentSettingsDto) {
    return this.payments.updatePaymentSettings(dto, user.sub);
  }

  @Put('settings')
  putSettings(@CurrentUser() user: JwtAccessPayload, @Body() dto: UpdatePaymentSettingsDto) {
    return this.payments.updatePaymentSettings(dto, user.sub);
  }

  @Post('test-link')
  testLink(@Body() body: { amount?: number }) {
    const amount = Number(body?.amount ?? 1);
    if (!Number.isFinite(amount) || amount < 1 || amount > 100) {
      throw new BadRequestException('Test amount must be between ₹1 and ₹100.');
    }
    return this.payments.buildTestLink(Math.round(amount * 100) / 100);
  }

  @Get('pending')
  listPending() {
    return this.payments.listPendingForAdmin();
  }

  @Get('failed')
  listFailed() {
    return this.payments.listFailedForAdmin();
  }

  @Post(':id/reconcile')
  reconcile(@CurrentUser() user: JwtAccessPayload, @Param('id') id: string, @Body() dto: ReconcilePaymentDto) {
    return this.payments.reconcile(id, user.sub, dto.status);
  }

  @Get('refunds')
  listRefunds() {
    return this.payments.listRefundsForAdmin();
  }

  @Post(':id/mark-refunded')
  markRefunded(@CurrentUser() user: JwtAccessPayload, @Param('id') id: string) {
    return this.payments.markRefunded(id, user.sub);
  }
}
