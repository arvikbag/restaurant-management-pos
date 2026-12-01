import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthUser, PaymentMethod, PermissionCode } from '@pos/shared';
import { IsBoolean, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { PaymentsService } from './payments.service';

class ProcessPaymentDto {
  @IsString()
  @IsNotEmpty()
  orderId!: string;

  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsBoolean()
  printThermal?: boolean;
}

class OpenShiftDto {
  @IsNumber()
  @Min(0)
  openingBalance!: number;
}

class CloseShiftDto {
  @IsNumber()
  @Min(0)
  closingBalance!: number;
}

@Controller('payments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  @RequirePermissions(PermissionCode.PAYMENTS_PROCESS)
  process(@CurrentUser() user: AuthUser, @Body() dto: ProcessPaymentDto) {
    return this.paymentsService.processPayment(
      user.branchId,
      user.id,
      user.fullName,
      dto.orderId,
      dto.method,
      dto.amount,
      dto.printThermal ?? false,
    );
  }

  @Get('register')
  @RequirePermissions(PermissionCode.PAYMENTS_PROCESS)
  getRegister(@CurrentUser() user: AuthUser) {
    return this.paymentsService.getActiveShift(user.branchId, user.id);
  }

  @Post('register/open')
  @RequirePermissions(PermissionCode.PAYMENTS_PROCESS)
  openRegister(@CurrentUser() user: AuthUser, @Body() dto: OpenShiftDto) {
    return this.paymentsService.openShift(user.branchId, user.id, dto.openingBalance);
  }

  @Post('register/close')
  @RequirePermissions(PermissionCode.REGISTER_CLOSE)
  closeRegister(@CurrentUser() user: AuthUser, @Body() dto: CloseShiftDto) {
    return this.paymentsService.closeShift(user.branchId, user.id, dto.closingBalance);
  }
}
