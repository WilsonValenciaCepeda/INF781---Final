import { Injectable, UnauthorizedException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { ConfigService } from '@nestjs/config';
import { User, UserRole, AccountStatus } from '../users/user.entity';
import { RefreshToken } from './refresh-token.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { Wallet } from '../wallets/wallet.entity';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private userRepo: Repository<User>,
    @InjectRepository(RefreshToken)
    private refreshTokenRepo: Repository<RefreshToken>,
    @InjectRepository(AuditLog)
    private auditLogRepo: Repository<AuditLog>,
    private dataSource: DataSource,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  // REGISTRO
  async register(registerDto: {
    fullName: string;
    ci: string;
    email: string;
    phone: string;
    password: string;
  }) {
    const existingEmail = await this.userRepo.findOne({ where: { email: registerDto.email } });
    if (existingEmail) {
      throw new ConflictException('El email ya está registrado');
    }

    const existingCi = await this.userRepo.findOne({ where: { ci: registerDto.ci } });
    if (existingCi) {
      throw new ConflictException('El CI ya está registrado');
    }

    const passwordHash = await bcrypt.hash(registerDto.password, 12);

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const user = await queryRunner.manager.save(User, {
        fullName: registerDto.fullName,
        ci: registerDto.ci,
        email: registerDto.email,
        phone: registerDto.phone,
        passwordHash,
        role: UserRole.USER,
        status: AccountStatus.ACTIVE,
      });

      await queryRunner.manager.save(Wallet, {
        userId: user.id,
        balance: 0,
        blockedBalance: 0,
      });

      await queryRunner.commitTransaction();
      return { message: 'Usuario registrado exitosamente', userId: user.id };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  // LOGIN
  async login(loginDto: { email: string; password: string; ip: string; userAgent: string }) {
    const { email, password, ip, userAgent } = loginDto;

    const user = await this.userRepo.findOne({
      where: { email },
      select: ['id', 'email', 'passwordHash', 'role', 'status', 'mfaEnabled', 'mfaSecret', 'loginAttempts', 'lockedUntil', 'fullName', 'phone', 'ci'],
    });

    if (!user) {
      await this.logAudit('LOGIN_FAILED', null, 'Usuario no encontrado', ip, userAgent);
      throw new UnauthorizedException('Credenciales inválidas');
    }

if (user.status === AccountStatus.BLOCKED) {
  throw new UnauthorizedException('❌ Su cuenta ha sido bloqueada permanentemente por el administrador. Contacte con soporte.');
}

    if (user.lockedUntil && new Date() < user.lockedUntil) {
      const remaining = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new UnauthorizedException(`Cuenta bloqueada temporalmente. Intente nuevamente en ${remaining} minutos.`);
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      user.loginAttempts += 1;
      if (user.loginAttempts >= 5) {
        user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
        user.loginAttempts = 0;
        await this.userRepo.save(user);
        await this.logAudit('ACCOUNT_BLOCKED', user.id, 'Cuenta bloqueada por 5 intentos fallidos', ip, userAgent);
        throw new UnauthorizedException('Demasiados intentos fallidos. Cuenta bloqueada por 15 minutos.');
      }
      await this.userRepo.save(user);
      await this.logAudit('LOGIN_FAILED', user.id, 'Contraseña incorrecta', ip, userAgent);
      throw new UnauthorizedException('Credenciales inválidas');
    }

    user.loginAttempts = 0;
    user.lockedUntil = null;
    await this.userRepo.save(user);

    await this.logAudit('LOGIN_SUCCESS', user.id, 'Login exitoso', ip, userAgent);

    if (user.mfaEnabled) {
      return {
        requiresMFA: true,
        userId: user.id,
        message: 'Se requiere verificación en dos pasos (TOTP)',
      };
    }

    return this.generateTokens(user, ip, userAgent);
  }

  async generateTokens(user: User, ip: string, userAgent: string) {
    const payload = { sub: user.id, email: user.email, role: user.role };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get('JWT_SECRET'),
      expiresIn: this.configService.get('JWT_EXPIRES_IN', '15m'),
    });

    const refreshToken = this.jwtService.sign(
      { sub: user.id },
      {
        secret: this.configService.get('REFRESH_SECRET'),
        expiresIn: this.configService.get('REFRESH_EXPIRES_IN', '7d'),
      }
    );

    const familyId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
    await this.refreshTokenRepo.save({
      token: refreshToken,
      userId: user.id,
      familyId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      ipAddress: ip,
      userAgent,
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        mfaEnabled: user.mfaEnabled,
      },
    };
  }

  // REFRESH TOKEN
  async refresh(oldRefreshToken: string, ip: string, userAgent: string) {
    const storedToken = await this.refreshTokenRepo.findOne({
      where: { token: oldRefreshToken },
      relations: ['user'],
    });

    if (!storedToken) {
      throw new UnauthorizedException('Refresh token inválido');
    }

    if (storedToken.revoked) {
      await this.revokeTokenFamily(storedToken.familyId);
      throw new UnauthorizedException('Refresh token reutilizado - sesión revocada por seguridad');
    }

    if (storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token expirado');
    }

    storedToken.revoked = true;
    storedToken.revokedAt = new Date();
    await this.refreshTokenRepo.save(storedToken);

    const familyId = storedToken.familyId || crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
    const newRefreshToken = this.jwtService.sign(
      { sub: storedToken.user.id },
      {
        secret: this.configService.get('REFRESH_SECRET'),
        expiresIn: this.configService.get('REFRESH_EXPIRES_IN', '7d'),
      }
    );

    await this.refreshTokenRepo.save({
      token: newRefreshToken,
      userId: storedToken.user.id,
      familyId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      ipAddress: ip,
      userAgent,
    });

    const payload = { sub: storedToken.user.id, email: storedToken.user.email, role: storedToken.user.role };
    const newAccessToken = this.jwtService.sign(payload, {
      secret: this.configService.get('JWT_SECRET'),
      expiresIn: this.configService.get('JWT_EXPIRES_IN', '15m'),
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }

  async revokeTokenFamily(familyId: string) {
    await this.refreshTokenRepo.update(
      { familyId, revoked: false },
      { revoked: true, revokedAt: new Date() }
    );
  }

  async logout(userId: string, refreshToken: string) {
    await this.refreshTokenRepo.update(
      { userId, token: refreshToken },
      { revoked: true, revokedAt: new Date() }
    );
    return { message: 'Sesión cerrada exitosamente' };
  }

  async getProfile(userId: string) {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: ['wallet'],
    });
    if (!user) {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      mfaEnabled: user.mfaEnabled,
      balance: user.wallet?.balance || 0,
    };
  }

  private async logAudit(action: string, userId: string | null, details: string, ip: string, userAgent: string) {
    await this.auditLogRepo.save({
      action,
      userId,
      details,
      ipAddress: ip,
      userAgent,
    });
  }
}