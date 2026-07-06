import { Controller, Get, Post, Body, UseGuards, Request, Ip, Headers } from '@nestjs/common';
import { WalletService } from './wallet.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@Controller('api/v1')
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(private walletService: WalletService) {}

  @Get('wallet')
  async getWallet(@Request() req: any) {
    return this.walletService.getBalance(req.user.id);
  }

  @Post('wallet/topup')
  async topUp(
    @Request() req: any,
    @Body() body: { amount: number; description?: string },
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.walletService.topUp(req.user.id, body.amount, body.description, ip, userAgent);
  }
}