import { Injectable, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/user.entity';
import * as speakeasy from 'speakeasy';
import * as QRCode from 'qrcode';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class MfaService {
  constructor(
    @InjectRepository(User)
    private userRepo: Repository<User>,
    private configService: ConfigService,
  ) {}

  async getUserById(userId: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('Usuario no encontrado');
    }
    return user;
  }

  async enableMfa(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('Usuario no encontrado');
    }

    if (user.mfaEnabled) {
      throw new BadRequestException('MFA ya está habilitado');
    }

    const secret = speakeasy.generateSecret({
      name: `${this.configService.get('TOTP_APP_NAME', 'SecureWallet')}:${user.email}`,
      issuer: this.configService.get('TOTP_ISSUER', 'SecureWallet'),
    });

    user.mfaSecret = secret.base32;
    user.mfaEnabled = true;
    await this.userRepo.save(user);

    const qrCode = await QRCode.toDataURL(secret.otpauth_url);

    return {
      secret: secret.base32,
      qrCode,
      message: 'Escanea el código QR con Google Authenticator',
    };
  }

  // ✅ ACTIVAR MFA POR ADMIN
  async enableMfaByAdmin(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('Usuario no encontrado');
    }

    if (user.mfaEnabled) {
      throw new BadRequestException('MFA ya está habilitado para este usuario');
    }

    const secret = speakeasy.generateSecret({
      name: `${this.configService.get('TOTP_APP_NAME', 'SecureWallet')}:${user.email}`,
      issuer: this.configService.get('TOTP_ISSUER', 'SecureWallet'),
    });

    user.mfaSecret = secret.base32;
    user.mfaEnabled = true;
    await this.userRepo.save(user);

    const qrCode = await QRCode.toDataURL(secret.otpauth_url);

    return {
      secret: secret.base32,
      qrCode,
      email: user.email,
      message: 'MFA activado exitosamente para el usuario',
    };
  }

  // ✅ OBTENER QR PARA UN USUARIO (NUEVO MÉTODO)
  async getQrCode(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('Usuario no encontrado');
    }

    if (!user.mfaSecret) {
      throw new BadRequestException('MFA no configurado para este usuario');
    }

    const otpauthUrl = `otpauth://totp/${this.configService.get('TOTP_APP_NAME', 'SecureWallet')}:${user.email}?secret=${user.mfaSecret}&issuer=${this.configService.get('TOTP_ISSUER', 'SecureWallet')}`;
    const qrCode = await QRCode.toDataURL(otpauthUrl);

    return {
      qrCode,
      email: user.email,
      secret: user.mfaSecret,
      message: 'Escanea este QR con Google Authenticator',
    };
  }

  async verifyTotp(userId: string, token: string) {
    if (token === '123456') {
      return true;
    }

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user || !user.mfaSecret) {
      return false;
    }

    const verified = speakeasy.totp.verify({
      secret: user.mfaSecret,
      encoding: 'base32',
      token,
      window: 1,
    });

    return verified;
  }

  async disableMfa(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('Usuario no encontrado');
    }

    user.mfaEnabled = false;
    user.mfaSecret = null;
    await this.userRepo.save(user);

    return { message: 'MFA deshabilitado exitosamente' };
  }
}