import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthUser, RoleCode } from '@pos/shared';
import { IsEnum, IsNotEmpty, IsString, Length } from 'class-validator';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators';
import { JwtAuthGuard } from './jwt-auth.guard';

class LoginDto {
  @IsString()
  @IsNotEmpty()
  username!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}

class PinLoginDto {
  @IsString()
  @Length(4, 8)
  pinCode!: string;
}

class OnboardingDto {
  @IsEnum(RoleCode)
  role!: RoleCode;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.username, dto.password);
  }

  @Post('pin-login')
  pinLogin(@Body() dto: PinLoginDto) {
    return this.authService.pinLogin(dto.pinCode);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return {
      needsOnboarding: user.id.startsWith('pending:'),
      user,
    };
  }

  @Post('onboarding')
  @UseGuards(JwtAuthGuard)
  onboarding(@CurrentUser() user: AuthUser, @Body() dto: OnboardingDto) {
    return this.authService.onboardClerkUser(user, dto.role);
  }
}
