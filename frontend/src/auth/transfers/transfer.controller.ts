import { Controller, Post, Body, UseGuards, Request, Ip, Headers, Param } from '@nestjs/common';
import { TransferService } from './transfer.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Throttle } from '@nestjs/throttler';

@Controller('api/v1/transfers')
@UseGuards(JwtAuthGuard)
export class TransferController {
  constructor(private transferService: TransferService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async createTransfer(
    @Request() req: any,
    @Body() body: {
      destinatario: string;
      monto: number;
      descripcion?: string;
    },
    @Headers('idempotency-key') idempotencyKey: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency-Key es requerido');
    }
    return this.transferService.createTransfer(
      req.user.id,
      body.destinatario,
      body.monto,
      body.descripcion,
      idempotencyKey,
      ip,
      userAgent,
    );
  }

  @Post(':id/confirm')
  async confirmTransfer(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { totpCode?: string },
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.transferService.confirmTransfer(
      req.user.id,
      id,
      body.totpCode || null,
      ip,
      userAgent,
    );
  }
}