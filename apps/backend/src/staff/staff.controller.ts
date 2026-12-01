import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { AuthUser, PermissionCode } from '@pos/shared';
import { IsArray, IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { StaffService } from './staff.service';

class CreateStaffDto {
  @IsString()
  @IsNotEmpty()
  username!: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsString()
  @MinLength(4)
  password!: string;

  @IsOptional()
  @IsString()
  pinCode?: string;

  @IsString()
  @IsNotEmpty()
  roleId!: string;
}

class ToggleActiveDto {
  @IsBoolean()
  isActive!: boolean;
}

class UpdateRolePermissionsDto {
  @IsArray()
  @IsEnum(PermissionCode, { each: true })
  permissions!: PermissionCode[];
}

@Controller('staff')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Get()
  @RequirePermissions(PermissionCode.STAFF_MANAGE)
  listUsers(@CurrentUser() user: AuthUser) {
    return this.staffService.listUsers(user.branchId);
  }

  @Get('roles')
  @RequirePermissions(PermissionCode.STAFF_MANAGE)
  listRoles() {
    return this.staffService.listRoles();
  }

  @Get('permissions')
  @RequirePermissions(PermissionCode.STAFF_MANAGE)
  listPermissions() {
    return this.staffService.listPermissions();
  }

  @Post()
  @RequirePermissions(PermissionCode.STAFF_MANAGE)
  createUser(@CurrentUser() user: AuthUser, @Body() dto: CreateStaffDto) {
    return this.staffService.createUser(user.branchId, dto);
  }

  @Patch(':id/active')
  @RequirePermissions(PermissionCode.STAFF_MANAGE)
  toggleActive(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ToggleActiveDto,
  ) {
    return this.staffService.toggleUserActive(user.branchId, id, dto.isActive);
  }

  @Put('roles/:roleId/permissions')
  @RequirePermissions(PermissionCode.STAFF_MANAGE)
  updateRolePermissions(
    @Param('roleId') roleId: string,
    @Body() dto: UpdateRolePermissionsDto,
  ) {
    return this.staffService.updateRolePermissions(roleId, dto.permissions);
  }
}
