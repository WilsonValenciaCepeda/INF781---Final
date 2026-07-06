import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull, MoreThan } from 'typeorm';
import { User } from '../users/user.entity';
import { Wallet } from '../wallets/wallet.entity';
import { Transaction, TransactionType, TransactionStatus } from '../transactions/transaction.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { MfaService } from '../auth/mfa.service';
import * as crypto from 'crypto';

@Injectable()
export class TransferService {
  constructor(
    @InjectRepository(User)
    private userRepo: Repository<User>,
    @InjectRepository(Wallet)
    private walletRepo: Repository<Wallet>,
    @InjectRepository(Transaction)
    private transactionRepo: Repository<Transaction>,
    @InjectRepository(AuditLog)
    private auditLogRepo: Repository<AuditLog>,
    private dataSource: DataSource,
    private mfaService: MfaService,
  ) {}


  async createTransfer(
    userId: string,
    destination: string,
    amount: number,
    description: string,
    idempotencyKey: string,
    ip: string,
    userAgent: string,
  ) {
    const existingTransaction = await this.transactionRepo.findOne({
      where: { id: idempotencyKey as any, userId },
    });
    if (existingTransaction) {
      return {
        transactionId: existingTransaction.id,
        status: existingTransaction.status,
        requiresTOTP: existingTransaction.requiresTOTP,
        message: 'Transacción ya procesada (idempotencia)',
      };
    }

    if (amount < 1) {
      throw new BadRequestException('El monto mínimo es 1.00 Bs');
    }
    if (amount > 5000) {
      throw new BadRequestException('El monto máximo por operación es 5,000.00 Bs');
    }

    const recipient = await this.userRepo.findOne({
      where: [
        { email: destination },
        { phone: destination },
      ],
    });

    if (!recipient) {
      throw new NotFoundException('Destinatario no encontrado');
    }

    if (recipient.id === userId) {
      throw new BadRequestException('No puedes transferirte a ti mismo');
    }

    const senderWallet = await this.walletRepo.findOne({
      where: { userId },
    });

    if (!senderWallet) {
      throw new NotFoundException('Billetera no encontrada');
    }

    const availableBalance = senderWallet.balance - senderWallet.blockedBalance;
    if (availableBalance < amount) {
      throw new BadRequestException('Saldo insuficiente');
    }

    const requiresTOTP = amount > 500;

    const transaction = await this.transactionRepo.save({
      id: idempotencyKey,
      type: TransactionType.SENT,
      status: TransactionStatus.PENDING,
      amount,
      description: description || `Transferencia a ${recipient.fullName}`,
      counterpartyId: recipient.id,
      counterpartyName: recipient.fullName,
      counterpartyEmail: recipient.email,
      requiresTOTP,
      expiresAt: new Date(Date.now() + 2 * 60 * 1000),
      wallet: senderWallet,
      userId,
      ipAddress: ip,
      userAgent,
    });

    await this.auditLogRepo.save({
      action: 'TRANSFER_CREATED',
      userId,
      details: `Transferencia de ${amount} Bs a ${recipient.email} (${recipient.fullName})${requiresTOTP ? ' - requiere TOTP' : ''}`,
      ipAddress: ip,
      userAgent,
    });

    return {
      transactionId: transaction.id,
      status: transaction.status,
      requiresTOTP,
      expiresAt: transaction.expiresAt,
      recipient: {
        name: recipient.fullName,
        email: recipient.email,
      },
    };
  }


  async confirmTransfer(
    userId: string,
    transactionId: string,
    totpCode: string | null,
    ip: string,
    userAgent: string,
  ) {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const transaction = await queryRunner.manager
        .createQueryBuilder(Transaction, 'transaction')
        .setLock('pessimistic_write')
        .where('transaction.id = :id', { id: transactionId })
        .andWhere('transaction.userId = :userId', { userId })
        .andWhere('transaction.status = :status', { status: TransactionStatus.PENDING })
        .getOne();

      if (!transaction) {
        throw new NotFoundException('Transacción no encontrada o ya procesada');
      }

      if (transaction.expiresAt && new Date() > transaction.expiresAt) {
        transaction.status = TransactionStatus.CANCELLED;
        await queryRunner.manager.save(transaction);
        throw new BadRequestException('La transacción ha expirado');
      }

      if (transaction.requiresTOTP) {
        if (!totpCode) {
          throw new BadRequestException('Se requiere código TOTP para montos mayores a 500 Bs');
        }
        const isValid = await this.mfaService.verifyTotp(userId, totpCode);
        if (!isValid) {
          throw new ForbiddenException('Código TOTP inválido');
        }
      }

      const senderWallet = await queryRunner.manager
        .createQueryBuilder(Wallet, 'wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId })
        .getOne();

      if (!senderWallet) {
        throw new NotFoundException('Billetera del remitente no encontrada');
      }

      const recipientWallet = await queryRunner.manager
        .createQueryBuilder(Wallet, 'wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :recipientId', { recipientId: transaction.counterpartyId })
        .getOne();

      if (!recipientWallet) {
        throw new NotFoundException('Billetera del destinatario no encontrada');
      }

      if (senderWallet.balance < transaction.amount) {
        transaction.status = TransactionStatus.FAILED;
        await queryRunner.manager.save(transaction);
        throw new BadRequestException('Saldo insuficiente');
      }

      senderWallet.balance = parseFloat((senderWallet.balance - transaction.amount).toFixed(2));
      recipientWallet.balance = parseFloat((recipientWallet.balance + transaction.amount).toFixed(2));

      await queryRunner.manager.save(senderWallet);
      await queryRunner.manager.save(recipientWallet);

      transaction.status = TransactionStatus.COMPLETED;
      transaction.balanceAfter = senderWallet.balance;
      transaction.completedAt = new Date();
      await queryRunner.manager.save(transaction);

      const receivedTransaction = await queryRunner.manager.save(Transaction, {
        type: TransactionType.RECEIVED,
        status: TransactionStatus.COMPLETED,
        amount: transaction.amount,
        balanceAfter: recipientWallet.balance,
        description: `Transferencia recibida de ${senderWallet.user?.fullName || 'usuario'}`,
        counterpartyId: userId,
        counterpartyName: senderWallet.user?.fullName || 'usuario',
        counterpartyEmail: senderWallet.user?.email || '',
        wallet: recipientWallet,
        userId: transaction.counterpartyId,
        completedAt: new Date(),
        ipAddress: ip,
        userAgent,
      });

      await queryRunner.commitTransaction();

      await this.auditLogRepo.save({
        action: 'TRANSFER_COMPLETED',
        userId,
        details: `Transferencia completada: ${transaction.amount} Bs a ${transaction.counterpartyEmail}`,
        ipAddress: ip,
        userAgent,
      });

      await this.auditLogRepo.save({
        action: 'TRANSFER_RECEIVED',
        userId: transaction.counterpartyId,
        details: `Recibió ${transaction.amount} Bs de ${senderWallet.user?.email || 'usuario'}`,
        ipAddress: ip,
        userAgent,
      });

      return {
        message: 'Transferencia completada exitosamente',
        transactionId: transaction.id,
        newBalance: senderWallet.balance,
        recipient: {
          name: transaction.counterpartyName,
          email: transaction.counterpartyEmail,
        },
        amount: transaction.amount,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}