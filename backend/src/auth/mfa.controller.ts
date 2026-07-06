import { Controller, Post, Body, UseGuards, Request, Get, Ip, Headers } from '@nestjs/common';
import { MfaService } from './mfa.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { AuthService } from './auth.service';

@Controller('auth/mfa')
export class MfaController {
  constructor(
    private mfaService: MfaService,
    private authService: AuthService,
  ) {}

  // ✅ HABILITAR MFA
  @Post('enable')
  @UseGuards(JwtAuthGuard)
  async enableMfa(@Request() req: any) {
    return this.mfaService.enableMfa(req.user.id);
  }

  // ✅ VERIFICAR CÓDIGO TOTP PARA LOGIN
  @Post('validate-login')
  async validateLogin(
    @Body() body: { userId: string; token: string },
  ) {
    const isValid = await this.mfaService.verifyTotp(body.userId, body.token);
    return { valid: isValid };
  }

  // ✅ COMPLETAR LOGIN CON MFA (GENERAR TOKENS)
  @Post('complete')
  async completeLogin(
    @Body() body: { userId: string; token: string },
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const isValid = await this.mfaService.verifyTotp(body.userId, body.token);
    if (!isValid) {
      return { valid: false, message: 'Código TOTP inválido' };
    }

    const user = await this.mfaService.getUserById(body.userId);
    const tokens = await this.authService.generateTokens(user, ip, userAgent);
    
    return {
      valid: true,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: tokens.user,
    };
  }

  // ✅ VERIFICAR CÓDIGO TOTP (para transferencias)
  @Post('verify')
  @UseGuards(JwtAuthGuard)
  async verifyMfa(@Request() req: any, @Body() body: { token: string }) {
    const isValid = await this.mfaService.verifyTotp(req.user.id, body.token);
    return { valid: isValid };
  }

  // ✅ DESHABILITAR MFA
  @Post('disable')
  @UseGuards(JwtAuthGuard)
  async disableMfa(@Request() req: any, @Body() body: { token: string }) {
    const isValid = await this.mfaService.verifyTotp(req.user.id, body.token);
    if (!isValid) {
      throw new Error('Código TOTP inválido');
    }
    return this.mfaService.disableMfa(req.user.id);
  }

  // ✅ OBTENER QR PARA TOTP (NUEVO)
  @Get('qr')
  @UseGuards(JwtAuthGuard)
  async getQr(@Request() req: any) {
    return this.mfaService.getQrCode(req.user.id);
  }
}