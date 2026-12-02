import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtAccessPayload } from '../auth/auth.types';
import { AreaManagerService } from './area-manager.service';
import { CreateAreaBannerDto, UpdateAreaBannerDto } from './dto/area-banner.dto';
import { SendAreaPushDto } from './dto/area-push.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('area_manager', 'admin')
@Controller('area-manager')
export class AreaManagerController {
  constructor(private readonly areaManagerService: AreaManagerService) {}

  @Get('profile')
  getProfile(@CurrentUser() user: JwtAccessPayload) {
    return this.areaManagerService.getManagerForUser(user.sub);
  }

  @Get('dashboard')
  getDashboard(
    @CurrentUser() user: JwtAccessPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.areaManagerService.getDashboardStats(user.sub, from, to);
  }

  @Get('vendors')
  getVendors(@CurrentUser() user: JwtAccessPayload) {
    return this.areaManagerService.getAreaVendors(user.sub);
  }

  @Get('orders')
  getOrders(
    @CurrentUser() user: JwtAccessPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.areaManagerService.getAreaOrders(user.sub, from, to);
  }

  @Get('orders/:type/:id')
  getOrderDetail(
    @CurrentUser() user: JwtAccessPayload,
    @Param('type') type: 'grocery' | 'food',
    @Param('id') id: string,
  ) {
    return this.areaManagerService.getAreaOrderDetail(user.sub, id, type);
  }

  @Get('delivery-partners')
  getDeliveryPartners(@CurrentUser() user: JwtAccessPayload) {
    return this.areaManagerService.getAreaDeliveryPartners(user.sub);
  }

  @Get('banners')
  getHeroBanners(@CurrentUser() user: JwtAccessPayload) {
    return this.areaManagerService.getAreaHeroBanners(user.sub);
  }

  @Post('banners')
  createHeroBanner(
    @CurrentUser() user: JwtAccessPayload,
    @Body() dto: CreateAreaBannerDto,
  ) {
    return this.areaManagerService.createAreaHeroBanner(user.sub, dto);
  }

  @Patch('banners/:id')
  updateHeroBanner(
    @CurrentUser() user: JwtAccessPayload,
    @Param('id') id: string,
    @Body() dto: UpdateAreaBannerDto,
  ) {
    return this.areaManagerService.updateAreaHeroBanner(user.sub, id, dto);
  }

  @Delete('banners/:id')
  deleteHeroBanner(
    @CurrentUser() user: JwtAccessPayload,
    @Param('id') id: string,
  ) {
    return this.areaManagerService.deleteAreaHeroBanner(user.sub, id);
  }

  @Post('notifications/send')
  sendAreaPush(
    @CurrentUser() user: JwtAccessPayload,
    @Body() dto: SendAreaPushDto,
  ) {
    return this.areaManagerService.sendAreaPushNotification(user.sub, dto);
  }
}
