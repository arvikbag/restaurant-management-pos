import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthUser, PermissionCode } from '@pos/shared';
import { IsNotEmpty, IsNumber, IsString, Min } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ReportsService } from './reports.service';

class CreateExpenseDto {
  @IsString()
  @IsNotEmpty()
  category!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  @IsNumber()
  @Min(0)
  amount!: number;
}

@Controller('reports')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('summary')
  @RequirePermissions(PermissionCode.REPORTS_VIEW)
  getSummary(@CurrentUser() user: AuthUser) {
    return this.reportsService.getSummary(user.branchId);
  }

  @Post('expenses')
  @RequirePermissions(PermissionCode.EXPENSES_MANAGE)
  createExpense(@CurrentUser() user: AuthUser, @Body() dto: CreateExpenseDto) {
    return this.reportsService.createExpense(user.branchId, dto);
  }

  @Post('backup')
  @RequirePermissions(PermissionCode.SETTINGS_MANAGE)
  createBackup(@CurrentUser() user: AuthUser) {
    return this.reportsService.createLocalBackup(user.branchId);
  }
}
