import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema implements MigrationInterface {
  name = 'InitialSchema';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Crear tabla users
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" character varying NOT NULL,
        "fullName" character varying NOT NULL,
        "ci" character varying NOT NULL,
        "phone" character varying NOT NULL,
        "passwordHash" character varying NOT NULL,
        "role" character varying NOT NULL DEFAULT 'USER',
        "status" character varying NOT NULL DEFAULT 'ACTIVE',
        "mfaSecret" character varying,
        "mfaEnabled" boolean NOT NULL DEFAULT false,
        "loginAttempts" integer NOT NULL DEFAULT 0,
        "lockedUntil" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "UQ_users_ci" UNIQUE ("ci"),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id")
      )
    `);

    // Crear tabla wallets
    await queryRunner.query(`
      CREATE TABLE "wallets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "balance" decimal(15,2) NOT NULL DEFAULT '0',
        "blockedBalance" decimal(15,2) NOT NULL DEFAULT '0',
        "userId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_wallets_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_wallets_user" FOREIGN KEY ("userId") REFERENCES "users"("id")
      )
    `);

    // Crear tabla transactions
    await queryRunner.query(`
      CREATE TABLE "transactions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "type" character varying NOT NULL,
        "status" character varying NOT NULL DEFAULT 'PENDING',
        "amount" decimal(15,2) NOT NULL,
        "balanceAfter" decimal(15,2),
        "description" character varying,
        "counterpartyId" character varying,
        "counterpartyName" character varying,
        "counterpartyEmail" character varying,
        "requiresTOTP" boolean,
        "expiresAt" TIMESTAMP,
        "walletId" uuid NOT NULL,
        "userId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "completedAt" TIMESTAMP,
        "ipAddress" character varying,
        "userAgent" character varying,
        CONSTRAINT "PK_transactions_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_transactions_wallet" FOREIGN KEY ("walletId") REFERENCES "wallets"("id"),
        CONSTRAINT "FK_transactions_user" FOREIGN KEY ("userId") REFERENCES "users"("id")
      )
    `);

    // Crear tabla refresh_tokens
    await queryRunner.query(`
      CREATE TABLE "refresh_tokens" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "token" character varying NOT NULL,
        "userId" uuid NOT NULL,
        "familyId" character varying,
        "revoked" boolean NOT NULL DEFAULT false,
        "revokedAt" TIMESTAMP,
        "expiresAt" TIMESTAMP NOT NULL,
        "ipAddress" character varying,
        "userAgent" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_refresh_tokens_token" UNIQUE ("token"),
        CONSTRAINT "PK_refresh_tokens_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_refresh_tokens_user" FOREIGN KEY ("userId") REFERENCES "users"("id")
      )
    `);

    // Crear tabla audit_logs
    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "action" character varying NOT NULL,
        "userId" uuid,
        "details" character varying,
        "ipAddress" character varying,
        "userAgent" character varying,
        "metadata" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audit_logs_user" FOREIGN KEY ("userId") REFERENCES "users"("id")
      )
    `);

    // Crear índices para rendimiento
    await queryRunner.query(`CREATE INDEX "IDX_transactions_userId" ON "transactions" ("userId")`);
    await queryRunner.query(`CREATE INDEX "IDX_transactions_walletId" ON "transactions" ("walletId")`);
    await queryRunner.query(`CREATE INDEX "IDX_refresh_tokens_userId" ON "refresh_tokens" ("userId")`);
    await queryRunner.query(`CREATE INDEX "IDX_audit_logs_userId" ON "audit_logs" ("userId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_logs"`);
    await queryRunner.query(`DROP TABLE "refresh_tokens"`);
    await queryRunner.query(`DROP TABLE "transactions"`);
    await queryRunner.query(`DROP TABLE "wallets"`);
    await queryRunner.query(`DROP TABLE "users"`);
  }
}