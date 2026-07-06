import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { WalletModule } from './wallets/wallet.module';
import { TransactionModule } from './transactions/transaction.module';
import { TransferModule } from './transfers/transfer.module';
import { AdminController } from './admin/admin.controller';
import { User } from './users/user.entity';
import { Wallet } from './wallets/wallet.entity';
import { RefreshToken } from './auth/refresh-token.entity';
import { AuditLog } from './audit/audit-log.entity';
import { Transaction } from './transactions/transaction.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get('DB_HOST', 'localhost'),
        port: parseInt(configService.get('DB_PORT', '5432')),
        username: configService.get('DB_USER', 'postgres'),
        password: configService.get('DB_PASSWORD', 'postgres'),
        database: configService.get('DB_NAME', 'securewallet'),
        entities: [User, Wallet, RefreshToken, AuditLog, Transaction],
        synchronize: true,
        logging: configService.get('NODE_ENV') === 'development',
      }),
      inject: [ConfigService],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 10,
      },
    ]),
    AuthModule,
    WalletModule,
    TransactionModule,
    TransferModule,
    TypeOrmModule.forFeature([User, AuditLog]),
  ],
  controllers: [AdminController], // ✅ ESTO ES LO IMPORTANTE
})
export class AppModule {}