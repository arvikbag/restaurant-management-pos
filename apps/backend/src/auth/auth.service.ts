import { createClerkClient, verifyToken } from '@clerk/backend';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthResponse, AuthUser, PermissionCode, RoleCode } from '@pos/shared';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(username: string, password: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({
      where: { username },
      include: {
        branch: true,
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.buildAuthResponse(user);
  }

  async pinLogin(pinCode: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findFirst({
      where: { pinCode, isActive: true },
      include: {
        branch: true,
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid staff PIN');
    }

    return this.buildAuthResponse(user);
  }

  /**
   * Verifies either a Clerk session JWT (when CLERK_SECRET_KEY is configured)
   * or a local fallback JWT, and resolves the restaurant staff record from Supabase.
   */
  async verifyAndResolveUser(token: string, requestPath = ''): Promise<AuthUser> {
    const rawSecret = process.env.CLERK_SECRET_KEY || '';
    const clerkSecret = rawSecret.trim().replace(/^["']|["']$/g, '');
    if (clerkSecret && clerkSecret.startsWith('sk_')) {
      try {
        const verified = await verifyToken(token, {
          secretKey: clerkSecret,
          clockSkewInMs: 60_000,
        });
        const clerkUserId = verified.sub;
        const resolved = await this.findOrLinkClerkUser(clerkUserId, clerkSecret);
        if (resolved) return resolved;

        // Allow /auth/me and /auth/onboarding before user chooses initial role
        if (
          requestPath.endsWith('/auth/me') ||
          requestPath.endsWith('/auth/onboarding')
        ) {
          const clerkClient = createClerkClient({ secretKey: clerkSecret });
          const cUser = await clerkClient.users.getUser(clerkUserId);
          const email = cUser.emailAddresses?.[0]?.emailAddress || `${clerkUserId}@clerk.local`;
          const fullName =
            [cUser.firstName, cUser.lastName].filter(Boolean).join(' ') || email;
          return {
            id: `pending:${clerkUserId}`,
            username: email,
            fullName,
            branchId: '',
            restaurantId: '',
            role: RoleCode.WAITER,
            permissions: [],
          };
        }

        throw new ForbiddenException('Account onboarding required');
      } catch (err) {
        if (err instanceof ForbiddenException) throw err;
        const reason = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Clerk verifyToken failed: ${reason}`);
        throw new UnauthorizedException(`Clerk session rejected: ${reason}`);
      }
    }

    try {
      const payload = this.jwtService.verify<AuthUser & { sub: string }>(token);
      return {
        id: payload.sub || payload.id,
        username: payload.username,
        fullName: payload.fullName,
        branchId: payload.branchId,
        restaurantId: payload.restaurantId,
        role: payload.role,
        permissions: payload.permissions,
      };
    } catch {
      const hasClerk = Boolean(clerkSecret && clerkSecret.startsWith('sk_'));
      throw new UnauthorizedException(
        hasClerk
          ? 'Invalid or expired session token'
          : 'Backend CLERK_SECRET_KEY is missing or invalid on Render',
      );
    }
  }

  private async findOrLinkClerkUser(
    clerkUserId: string,
    clerkSecret: string,
  ): Promise<AuthUser | null> {
    const include = {
      branch: true,
      role: { include: { permissions: { include: { permission: true } } } },
    };

    let user = await this.prisma.user.findUnique({
      where: { clerkUserId },
      include,
    });

    if (!user) {
      const clerkClient = createClerkClient({ secretKey: clerkSecret });
      const cUser = await clerkClient.users.getUser(clerkUserId);
      const email = cUser.emailAddresses?.[0]?.emailAddress;
      if (email) {
        const byEmail = await this.prisma.user.findUnique({
          where: { email },
          include,
        });
        if (byEmail) {
          user = await this.prisma.user.update({
            where: { id: byEmail.id },
            data: { clerkUserId },
            include,
          });
        }
      }
    }

    if (!user || !user.isActive) return null;
    return this.toAuthUser(user);
  }

  async onboardClerkUser(
    pendingUser: AuthUser,
    requestedRole: RoleCode,
  ): Promise<AuthUser> {
    if (!pendingUser.id.startsWith('pending:')) {
      return pendingUser;
    }

    const allowSelfAssign = process.env.ALLOW_SELF_ROLE_ASSIGN !== 'false';
    const existingManagerCount = await this.prisma.user.count({
      where: { clerkUserId: { not: null }, role: { code: RoleCode.MANAGER } },
    });

    if (!allowSelfAssign && existingManagerCount > 0) {
      throw new ForbiddenException(
        'Ask your restaurant Manager to register your email in Staff Management',
      );
    }

    const clerkUserId = pendingUser.id.replace('pending:', '');
    const branch = await this.prisma.branch.findFirst();
    if (!branch) {
      throw new BadRequestException('Database not seeded yet');
    }

    const roleCode =
      existingManagerCount === 0 && !allowSelfAssign ? RoleCode.MANAGER : requestedRole;
    const role = await this.prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) throw new BadRequestException(`Unknown role: ${roleCode}`);

    const usernameBase = pendingUser.username.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '');
    const uniqueUsername = `${usernameBase || 'staff'}_${clerkUserId.slice(-5)}`;

    const created = await this.prisma.user.create({
      data: {
        branchId: branch.id,
        roleId: role.id,
        clerkUserId,
        email: pendingUser.username.includes('@') ? pendingUser.username : null,
        username: uniqueUsername,
        fullName: pendingUser.fullName,
        passwordHash: await bcrypt.hash(clerkUserId, 8),
      },
      include: {
        branch: true,
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });

    return this.toAuthUser(created);
  }

  private toAuthUser(user: {
    id: string;
    username: string;
    fullName: string;
    branchId: string;
    branch: { restaurantId: string };
    role: {
      code: string;
      permissions: { permission: { code: string } }[];
    };
  }): AuthUser {
    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      branchId: user.branchId,
      restaurantId: user.branch.restaurantId,
      role: user.role.code as RoleCode,
      permissions: user.role.permissions.map(
        (rp) => rp.permission.code as PermissionCode,
      ),
    };
  }

  private buildAuthResponse(user: {
    id: string;
    username: string;
    fullName: string;
    branchId: string;
    branch: { restaurantId: string };
    role: {
      code: string;
      permissions: { permission: { code: string } }[];
    };
  }): AuthResponse {
    const authUser = this.toAuthUser(user);
    return {
      accessToken: this.jwtService.sign({ ...authUser, sub: authUser.id }),
      user: authUser,
    };
  }
}
