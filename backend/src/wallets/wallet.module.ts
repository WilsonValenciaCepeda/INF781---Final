import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Wallet } from './wallet.entity';
import { Transaction } from '../transactions/transaction.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { WalletController } from './wallet.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Wallet, Transaction, AuditLog])],
  controllers: [WalletController],
  exports: [TypeOrmModule],
})
export class WalletModule {}