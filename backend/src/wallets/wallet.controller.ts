import { Controller, Get, Post, Body, UseGuards, Request, Ip, Headers } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Wallet } from './wallet.entity';
import { Transaction, TransactionType, TransactionStatus } from '../transactions/transaction.entity';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuditLog } from '../audit/audit-log.entity';

@Controller('wallet')
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(
    @InjectRepository(Wallet)
    private walletRepo: Repository<Wallet>,
    @InjectRepository(Transaction)
    private transactionRepo: Repository<Transaction>,
    @InjectRepository(AuditLog)
    private auditLogRepo: Repository<AuditLog>,
    private dataSource: DataSource,
  ) {}

  @Get()
  async getBalance(@Request() req: any) {
    const wallet = await this.walletRepo.findOne({
      where: { userId: req.user.id },
    });

    if (!wallet) {
      return {
        balance: 0,
        blockedBalance: 0,
        availableBalance: 0,
      };
    }

    return {
      balance: Number(wallet.balance),
      blockedBalance: Number(wallet.blockedBalance),
      availableBalance: Number(wallet.balance) - Number(wallet.blockedBalance),
    };
  }

  // ✅ RECARGA DE SALDO
  @Post('topup')
  async topUp(
    @Request() req: any,
    @Body() body: { amount: number; description?: string },
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const userId = req.user.id;
    const amount = Number(body.amount);
    const description = body.description || 'Recarga de saldo';

    // Validaciones
    if (amount <= 0) {
      throw new Error('El monto debe ser mayor a 0');
    }

    if (amount > 1000000) {
      throw new Error('El monto máximo por recarga es 1,000,000 Bs');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Bloquear billetera para actualización
      const wallet = await queryRunner.manager
        .createQueryBuilder(Wallet, 'wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId })
        .getOne();

      if (!wallet) {
        throw new Error('Billetera no encontrada');
      }

      // Actualizar saldo
      wallet.balance = Number(wallet.balance) + amount;
      await queryRunner.manager.save(wallet);

      // Registrar transacción
      const transaction = await queryRunner.manager.save(Transaction, {
        type: TransactionType.TOPUP,
        status: TransactionStatus.COMPLETED,
        amount: amount,
        balanceAfter: wallet.balance,
        description: description,
        walletId: wallet.id,
        userId: userId,
        completedAt: new Date(),
        ipAddress: ip,
        userAgent: userAgent,
      });

      await queryRunner.commitTransaction();

      // Audit log
      await this.auditLogRepo.save({
        action: 'TOPUP_COMPLETED',
        userId: userId,
        details: `Recarga de ${amount} Bs. Saldo nuevo: ${wallet.balance}`,
        ipAddress: ip,
        userAgent: userAgent,
      });

      return {
        message: 'Recarga exitosa',
        transactionId: transaction.id,
        newBalance: Number(wallet.balance),
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}