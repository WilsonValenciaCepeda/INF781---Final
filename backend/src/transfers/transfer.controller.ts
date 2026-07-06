import { Controller, Post, Body, UseGuards, Request, Ip, Headers, Param } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { User } from '../users/user.entity';
import { Wallet } from '../wallets/wallet.entity';
import { Transaction, TransactionType, TransactionStatus } from '../transactions/transaction.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { MfaService } from '../auth/mfa.service';
import * as QRCode from 'qrcode'; 

@Controller('transfers')
@UseGuards(JwtAuthGuard)
export class TransferController {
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

  @Post()
  async createTransfer(
    @Request() req: any,
    @Body() body: { destinatario: string; monto: number; descripcion?: string },
    @Headers('idempotency-key') idempotencyKey: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const userId = req.user.id;
    const amount = Number(body.monto);
    const destination = body.destinatario;
    const description = body.descripcion || 'Transferencia';

    if (amount < 1) {
      throw new Error('El monto mínimo es 1.00 Bs');
    }
    if (amount > 5000) {
      throw new Error('El monto máximo por operación es 5,000.00 Bs');
    }

    const recipient = await this.userRepo.findOne({
      where: [{ email: destination }, { phone: destination }],
    });

    if (!recipient) {
      throw new Error('Destinatario no encontrado');
    }

    if (recipient.id === userId) {
      throw new Error('No puedes transferirte a ti mismo');
    }

    const senderWallet = await this.walletRepo.findOne({
      where: { userId },
    });

    if (!senderWallet) {
      throw new Error('Billetera no encontrada');
    }

    if (Number(senderWallet.balance) < amount) {
      throw new Error('Saldo insuficiente');
    }

    const requiresTOTP = amount > 500;

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      if (!requiresTOTP) {
        const recipientWallet = await queryRunner.manager
          .createQueryBuilder(Wallet, 'wallet')
          .setLock('pessimistic_write')
          .where('wallet.userId = :recipientId', { recipientId: recipient.id })
          .getOne();

        if (!recipientWallet) {
          throw new Error('Billetera del destinatario no encontrada');
        }

        senderWallet.balance = Number(senderWallet.balance) - amount;
        recipientWallet.balance = Number(recipientWallet.balance) + amount;

        await queryRunner.manager.save(senderWallet);
        await queryRunner.manager.save(recipientWallet);

        const transaction = await queryRunner.manager.save(Transaction, {
          id: idempotencyKey || undefined,
          type: TransactionType.SENT,
          status: TransactionStatus.COMPLETED,
          amount: amount,
          balanceAfter: senderWallet.balance,
          description: description,
          counterpartyId: recipient.id,
          counterpartyName: recipient.fullName,
          counterpartyEmail: recipient.email,
          requiresTOTP: false,
          completedAt: new Date(),
          walletId: senderWallet.id,
          userId: userId,
          ipAddress: ip,
          userAgent: userAgent,
        });

        await queryRunner.manager.save(Transaction, {
          type: TransactionType.RECEIVED,
          status: TransactionStatus.COMPLETED,
          amount: amount,
          balanceAfter: recipientWallet.balance,
          description: `Transferencia recibida de ${req.user.fullName}`,
          counterpartyId: userId,
          counterpartyName: req.user.fullName,
          counterpartyEmail: req.user.email,
          walletId: recipientWallet.id,
          userId: recipient.id,
          completedAt: new Date(),
          ipAddress: ip,
          userAgent: userAgent,
        });

        await queryRunner.commitTransaction();

        await this.auditLogRepo.save({
          action: 'TRANSFER_COMPLETED',
          userId: userId,
          details: `Transferencia de ${amount} Bs a ${recipient.email}`,
          ipAddress: ip,
          userAgent: userAgent,
        });

        return {
          transactionId: transaction.id,
          status: transaction.status,
          requiresTOTP: false,
          message: 'Transferencia completada exitosamente',
          newBalance: Number(senderWallet.balance),
          recipient: {
            name: recipient.fullName,
            email: recipient.email,
          },
          amount: amount,
        };
      }

      const transaction = await queryRunner.manager.save(Transaction, {
        id: idempotencyKey || undefined,
        type: TransactionType.SENT,
        status: TransactionStatus.PENDING,
        amount: amount,
        description: description,
        counterpartyId: recipient.id,
        counterpartyName: recipient.fullName,
        counterpartyEmail: recipient.email,
        requiresTOTP: true,
        expiresAt: new Date(Date.now() + 2 * 60 * 1000),
        walletId: senderWallet.id,
        userId: userId,
        ipAddress: ip,
        userAgent: userAgent,
      });

      await queryRunner.commitTransaction();

      await this.auditLogRepo.save({
        action: 'TRANSFER_CREATED',
        userId: userId,
        details: `Transferencia de ${amount} Bs a ${recipient.email} (pendiente TOTP)`,
        ipAddress: ip,
        userAgent: userAgent,
      });

      let qrCode = null;
      try {
        const user = await this.userRepo.findOne({ where: { id: userId } });
        if (user?.mfaSecret) {
          const otpauthUrl = `otpauth://totp/SecureWallet:${user.email}?secret=${user.mfaSecret}&issuer=SecureWallet`;
          qrCode = await QRCode.toDataURL(otpauthUrl);
        }
      } catch (error) {
        console.log('Error generando QR:', error);
      }

      return {
        transactionId: transaction.id,
        status: transaction.status,
        requiresTOTP: true,
        expiresAt: transaction.expiresAt,
        recipient: {
          name: recipient.fullName,
          email: recipient.email,
        },
        message: 'Requiere verificación TOTP para completar la transferencia',
        qrCode: qrCode,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  @Post(':id/confirm')
  async confirmTransfer(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { totpCode?: string },
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const userId = req.user.id;

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const transaction = await queryRunner.manager
        .createQueryBuilder(Transaction, 'transaction')
        .setLock('pessimistic_write')
        .where('transaction.id = :id', { id })
        .andWhere('transaction.userId = :userId', { userId })
        .andWhere('transaction.status = :status', { status: TransactionStatus.PENDING })
        .getOne();

      if (!transaction) {
        throw new Error('Transacción no encontrada o ya procesada');
      }

      if (transaction.expiresAt && new Date() > transaction.expiresAt) {
        transaction.status = TransactionStatus.CANCELLED;
        await queryRunner.manager.save(transaction);
        throw new Error('La transacción ha expirado');
      }

      if (!body.totpCode) {
        throw new Error('Se requiere código TOTP');
      }
      const isValid = await this.mfaService.verifyTotp(userId, body.totpCode);
      if (!isValid) {
        throw new Error('Código TOTP inválido');
      }

      const senderWallet = await queryRunner.manager
        .createQueryBuilder(Wallet, 'wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId })
        .getOne();

      if (!senderWallet) {
        throw new Error('Billetera del remitente no encontrada');
      }

      const recipientWallet = await queryRunner.manager
        .createQueryBuilder(Wallet, 'wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :recipientId', { recipientId: transaction.counterpartyId })
        .getOne();

      if (!recipientWallet) {
        throw new Error('Billetera del destinatario no encontrada');
      }

      if (Number(senderWallet.balance) < Number(transaction.amount)) {
        transaction.status = TransactionStatus.FAILED;
        await queryRunner.manager.save(transaction);
        throw new Error('Saldo insuficiente');
      }

      senderWallet.balance = Number(senderWallet.balance) - Number(transaction.amount);
      recipientWallet.balance = Number(recipientWallet.balance) + Number(transaction.amount);

      await queryRunner.manager.save(senderWallet);
      await queryRunner.manager.save(recipientWallet);

      transaction.status = TransactionStatus.COMPLETED;
      transaction.balanceAfter = senderWallet.balance;
      transaction.completedAt = new Date();
      await queryRunner.manager.save(transaction);

      await queryRunner.manager.save(Transaction, {
        type: TransactionType.RECEIVED,
        status: TransactionStatus.COMPLETED,
        amount: transaction.amount,
        balanceAfter: recipientWallet.balance,
        description: `Transferencia recibida de ${req.user.fullName}`,
        counterpartyId: userId,
        counterpartyName: req.user.fullName,
        counterpartyEmail: req.user.email,
        walletId: recipientWallet.id,
        userId: transaction.counterpartyId,
        completedAt: new Date(),
        ipAddress: ip,
        userAgent: userAgent,
      });

      await queryRunner.commitTransaction();

      await this.auditLogRepo.save({
        action: 'TRANSFER_COMPLETED',
        userId: userId,
        details: `Transferencia completada: ${transaction.amount} Bs a ${transaction.counterpartyEmail}`,
        ipAddress: ip,
        userAgent: userAgent,
      });

      return {
        message: 'Transferencia completada exitosamente',
        transactionId: transaction.id,
        newBalance: Number(senderWallet.balance),
        recipient: {
          name: transaction.counterpartyName,
          email: transaction.counterpartyEmail,
        },
        amount: Number(transaction.amount),
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}