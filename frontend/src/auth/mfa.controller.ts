import { Controller, Post, Body, UseGuards, Request, Get } from '@nestjs/common';
import { MfaService } from './mfa.service';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('api/v1/auth/mfa')
export class MfaController {
  constructor(private mfaService: MfaService) {}

  @Post('enable')
  @UseGuards(JwtAuthGuard)
  async enableMfa(@Request() req: any) {
    return this.mfaService.enableMfa(req.user.id);
  }

  @Post('verify')
  async verifyMfa(@Body() body: { userId: string; token: string }) {
    return this.mfaService.verifyAndEnableMfa(body.userId, body.token);
  }

  @Post('disable')
  @UseGuards(JwtAuthGuard)
  async disableMfa(@Request() req: any, @Body() body: { token: string }) {
    return this.mfaService.disableMfa(req.user.id, body.token);
  }

  @Post('validate-login')
  async validateLogin(@Body() body: { userId: string; token: string }) {
    const isValid = await this.mfaService.verifyTotp(body.userId, body.token);
    return { valid: isValid };
  }
}