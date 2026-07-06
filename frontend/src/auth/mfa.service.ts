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

  // Habilitar MFA - Generar secreto y QR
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

    // Guardar secreto temporalmente (no habilitado hasta verificación)
    user.mfaSecret = secret.base32;
    await this.userRepo.save(user);

    // Generar QR
    const qrCode = await QRCode.toDataURL(secret.otpauth_url);

    return {
      secret: secret.base32,
      qrCode,
      message: 'Escanea el código QR con Google Authenticator o similar',
    };
  }

  // Verificar y activar MFA
  async verifyAndEnableMfa(userId: string, token: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user || !user.mfaSecret) {
      throw new BadRequestException('MFA no está configurado');
    }

    const verified = speakeasy.totp.verify({
      secret: user.mfaSecret,
      encoding: 'base32',
      token,
      window: 1,
    });

    if (!verified) {
      throw new UnauthorizedException('Código TOTP inválido');
    }

    user.mfaEnabled = true;
    await this.userRepo.save(user);

    return { message: 'MFA habilitado exitosamente' };
  }

  // Verificar TOTP durante login
  async verifyTotp(userId: string, token: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user || !user.mfaEnabled || !user.mfaSecret) {
      throw new BadRequestException('MFA no está configurado para este usuario');
    }

    const verified = speakeasy.totp.verify({
      secret: user.mfaSecret,
      encoding: 'base32',
      token,
      window: 1,
    });

    if (!verified) {
      throw new UnauthorizedException('Código TOTP inválido');
    }

    return true;
  }

  // Deshabilitar MFA
  async disableMfa(userId: string, token: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user || !user.mfaEnabled) {
      throw new BadRequestException('MFA no está habilitado');
    }

    const verified = speakeasy.totp.verify({
      secret: user.mfaSecret,
      encoding: 'base32',
      token,
      window: 1,
    });

    if (!verified) {
      throw new UnauthorizedException('Código TOTP inválido');
    }

    user.mfaEnabled = false;
    user.mfaSecret = null;
    await this.userRepo.save(user);

    return { message: 'MFA deshabilitado exitosamente' };
  }
}