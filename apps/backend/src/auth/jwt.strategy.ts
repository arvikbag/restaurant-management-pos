import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { AuthUser } from '@pos/shared';
import { ExtractJwt, Strategy } from 'passport-jwt';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'change-me-local-restaurant-lan-secret-2026',
    });
  }

  validate(payload: AuthUser & { sub: string }): AuthUser {
    return {
      id: payload.sub || payload.id,
      username: payload.username,
      fullName: payload.fullName,
      branchId: payload.branchId,
      restaurantId: payload.restaurantId,
      role: payload.role,
      permissions: payload.permissions,
    };
  }
}
