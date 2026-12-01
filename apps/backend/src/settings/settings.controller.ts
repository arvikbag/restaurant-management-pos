import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { AuthUser, PermissionCode } from '@pos/shared';
import { IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { PrismaService } from '../prisma/prisma.service';

class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  restaurantName?: string;

  @IsOptional()
  @IsString()
  taxId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  taxRate?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  printerHost?: string;

  @IsOptional()
  @IsInt()
  printerPort?: number;
}

@Controller('settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SettingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  getSettings(@CurrentUser() user: AuthUser) {
    return this.prisma.branch.findUnique({
      where: { id: user.branchId },
      include: { restaurant: true },
    });
  }

  @Patch()
  @RequirePermissions(PermissionCode.SETTINGS_MANAGE)
  async updateSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateSettingsDto,
  ) {
    await this.prisma.restaurant.update({
      where: { id: user.restaurantId },
      data: {
        name: dto.restaurantName,
        taxId: dto.taxId,
        taxRate: dto.taxRate,
        currency: dto.currency,
      },
    });

    return this.prisma.branch.update({
      where: { id: user.branchId },
      data: {
        printerHost: dto.printerHost,
        printerPort: dto.printerPort,
      },
      include: { restaurant: true },
    });
  }
}
