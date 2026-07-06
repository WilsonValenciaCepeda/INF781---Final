import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Wallet } from './wallet.entity';
import { User } from '../users/user.entity';
import { Transaction, TransactionType, TransactionStatus } from '../transactions/transaction.entity';
import { AuditLog } from '../audit/audit-log.entity';

@Injectable()
export class WalletService {
  constructor(
    @InjectRepository(Wallet)
    private walletRepo: Repository<Wallet>,
    @InjectRepository(Transaction)
    private transactionRepo: Repository<Transaction>,
    @InjectRepository(AuditLog)
    private auditLogRepo: Repository<AuditLog>,
    private dataSource: DataSource,
  ) {}


  async getBalance(userId: string) {
    const wallet = await this.walletRepo.findOne({
      where: { userId },
      relations: ['user'],
    });

    if (!wallet) {
      throw new NotFoundException('Billetera no encontrada');
    }

    return {
      balance: wallet.balance,
      blockedBalance: wallet.blockedBalance,
      availableBalance: wallet.balance - wallet.blockedBalance,
    };
  }


  async topUp(userId: string, amount: number, description: string, ip: string, userAgent: string) {
    if (amount <= 0) {
      throw new BadRequestException('El monto debe ser mayor a 0');
    }

    if (amount > 1000000) {
      throw new BadRequestException('El monto máximo por recarga es 1,000,000 Bs');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const wallet = await queryRunner.manager
        .createQueryBuilder(Wallet, 'wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId })
        .getOne();

      if (!wallet) {
        throw new NotFoundException('Billetera no encontrada');
      }

      wallet.balance = parseFloat((wallet.balance + amount).toFixed(2));
      await queryRunner.manager.save(wallet);

      const transaction = await queryRunner.manager.save(Transaction, {
        type: TransactionType.TOPUP,
        status: TransactionStatus.COMPLETED,
        amount,
        balanceAfter: wallet.balance,
        description: description || 'Recarga de saldo',
        wallet,
        userId,
        completedAt: new Date(),
        ipAddress: ip,
        userAgent,
      });

      await queryRunner.commitTransaction();

      // Audit log
      await this.auditLogRepo.save({
        action: 'TOPUP_COMPLETED',
        userId,
        details: `Recarga de ${amount} Bs. Saldo nuevo: ${wallet.balance}`,
        ipAddress: ip,
        userAgent,
      });

      return {
        message: 'Recarga exitosa',
        transactionId: transaction.id,
        newBalance: wallet.balance,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}