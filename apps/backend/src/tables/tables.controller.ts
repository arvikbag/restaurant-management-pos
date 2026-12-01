import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthUser, PermissionCode, TableStatus } from '@pos/shared';
import { IsEnum, IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { TablesService } from './tables.service';

class CreateTableDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsInt()
  @Min(1)
  capacity!: number;
}

class UpdateTableStatusDto {
  @IsEnum(TableStatus)
  status!: TableStatus;
}

@Controller('tables')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.tablesService.list(user.branchId);
  }

  @Post()
  @RequirePermissions(PermissionCode.TABLES_MANAGE)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTableDto) {
    return this.tablesService.create(user.branchId, dto.name, dto.capacity);
  }

  @Patch(':id/status')
  @RequirePermissions(PermissionCode.TABLES_MANAGE)
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateTableStatusDto,
  ) {
    return this.tablesService.updateStatus(user.branchId, id, dto.status);
  }
}
