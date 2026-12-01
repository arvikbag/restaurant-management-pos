import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthUser, PermissionCode } from '@pos/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { OrdersService } from './orders.service';

class OrderLineDto {
  @IsString()
  @IsNotEmpty()
  menuItemId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

class CreateOrderDto {
  @IsOptional()
  @IsString()
  tableId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  items!: OrderLineDto[];
}

class AddOrderItemsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  items!: OrderLineDto[];
}

class ApplyDiscountDto {
  @IsNumber()
  @Min(0)
  discountAmount!: number;
}

@Controller('orders')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @RequirePermissions(PermissionCode.ORDERS_VIEW)
  list(
    @CurrentUser() user: AuthUser,
    @Query('includeCompleted') includeCompleted?: string,
  ) {
    return this.ordersService.listOrders(
      user.branchId,
      includeCompleted === 'true',
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.ORDERS_VIEW)
  getOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.ordersService.getOrder(user.branchId, id);
  }

  @Post()
  @RequirePermissions(PermissionCode.ORDERS_CREATE)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrderDto) {
    return this.ordersService.createOrder(user.branchId, user.id, dto);
  }

  @Post(':id/items')
  @RequirePermissions(PermissionCode.ORDERS_MODIFY)
  addItems(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AddOrderItemsDto,
  ) {
    return this.ordersService.addItems(user.branchId, id, dto.items);
  }

  @Patch(':id/discount')
  @RequirePermissions(PermissionCode.ORDERS_DISCOUNT)
  applyDiscount(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ApplyDiscountDto,
  ) {
    return this.ordersService.applyDiscount(
      user.branchId,
      id,
      dto.discountAmount,
    );
  }

  @Patch(':id/serve')
  @RequirePermissions(PermissionCode.ORDERS_MODIFY)
  markServed(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.ordersService.markServed(user.branchId, id);
  }

  @Patch(':id/deliver')
  @RequirePermissions(PermissionCode.ORDERS_MODIFY)
  markDelivered(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.ordersService.markServed(user.branchId, id);
  }
}
