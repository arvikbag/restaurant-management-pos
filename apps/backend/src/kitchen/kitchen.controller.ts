import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { AuthUser, KotStatus, PermissionCode } from '@pos/shared';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { KitchenService } from './kitchen.service';

class UpdateKotStatusDto {
  @IsEnum(KotStatus)
  status!: KotStatus;

  @IsOptional()
  @IsString()
  rejectionReason?: string;
}

@Controller('kitchen')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class KitchenController {
  constructor(private readonly kitchenService: KitchenService) {}

  @Get('kots')
  @RequirePermissions(PermissionCode.ORDERS_VIEW)
  listKots(
    @CurrentUser() user: AuthUser,
    @Query('history') history?: string,
  ) {
    return this.kitchenService.listKots(user.branchId, history === 'true');
  }

  @Patch('kots/:id/status')
  @RequirePermissions(PermissionCode.KOT_MANAGE)
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateKotStatusDto,
  ) {
    return this.kitchenService.updateKotStatus(
      user.branchId,
      id,
      dto.status,
      dto.rejectionReason,
    );
  }
}
