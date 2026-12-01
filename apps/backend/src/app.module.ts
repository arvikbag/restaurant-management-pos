import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { InventoryModule } from './inventory/inventory.module';
import { KitchenModule } from './kitchen/kitchen.module';
import { MenuModule } from './menu/menu.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { RealtimeModule } from './realtime/realtime.module';
import { ReportsModule } from './reports/reports.module';
import { SettingsModule } from './settings/settings.module';
import { StaffModule } from './staff/staff.module';
import { TablesModule } from './tables/tables.module';

@Controller('health')
class HealthController {
  @Get()
  check() {
    return { status: 'ok', service: 'restaurant-pos-backend', timestamp: new Date().toISOString() };
  }
}

@Module({
  imports: [
    PrismaModule,
    RealtimeModule,
    AuthModule,
    TablesModule,
    MenuModule,
    InventoryModule,
    OrdersModule,
    KitchenModule,
    PaymentsModule,
    StaffModule,
    ReportsModule,
    SettingsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
