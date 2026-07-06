import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';

async function seed() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  console.log('📦 Conectado a la base de datos');

  const userRepo = dataSource.getRepository('User');
  const walletRepo = dataSource.getRepository('Wallet');

  // ELIMINAR TODOS LOS DATOS CON CASCADE
  console.log('🧹 Eliminando datos existentes...');
  
  // Usar CASCADE para eliminar todas las tablas relacionadas
  await dataSource.query('TRUNCATE TABLE "transactions" CASCADE');
  await dataSource.query('TRUNCATE TABLE "refresh_tokens" CASCADE');
  await dataSource.query('TRUNCATE TABLE "audit_logs" CASCADE');
  await dataSource.query('TRUNCATE TABLE "wallets" CASCADE');
  await dataSource.query('TRUNCATE TABLE "users" CASCADE');
  
  console.log('✅ Datos eliminados');

  // Crear ADMIN
  console.log('👤 Creando usuario ADMIN...');
  const adminPassword = await bcrypt.hash('valencia', 12);
  const admin = await userRepo.save({
    fullName: 'Administrador SecureWallet',
    email: 'admin@gmail.com',
    ci: '123456789',
    phone: '70000000',
    passwordHash: adminPassword,
    role: 'ADMIN',
    status: 'ACTIVE',
    mfaEnabled: false,
    loginAttempts: 0,
  });
  await walletRepo.save({
    userId: admin.id,
    balance: 0,
    blockedBalance: 0,
  });
  console.log('✅ ADMIN creado: admin@gmail.com / valencia');

  // Crear USER1
  console.log('👤 Creando usuario USER1...');
  const user1Password = await bcrypt.hash('valencia', 12);
  const user1 = await userRepo.save({
    fullName: 'Usuario 1',
    email: 'user1@gmail.com',
    ci: '123456781',
    phone: '70000001',
    passwordHash: user1Password,
    role: 'USER',
    status: 'ACTIVE',
    mfaEnabled: false,
    loginAttempts: 0,
  });
  await walletRepo.save({
    userId: user1.id,
    balance: 1000,
    blockedBalance: 0,
  });
  console.log('✅ USER1 creado: user1@gmail.com / valencia (saldo: Bs 1000)');

  // Crear USER2
  console.log('👤 Creando usuario USER2...');
  const user2Password = await bcrypt.hash('valencia', 12);
  const user2 = await userRepo.save({
    fullName: 'Usuario 2',
    email: 'user2@gmail.com',
    ci: '123456782',
    phone: '70000002',
    passwordHash: user2Password,
    role: 'USER',
    status: 'ACTIVE',
    mfaEnabled: false,
    loginAttempts: 0,
  });
  await walletRepo.save({
    userId: user2.id,
    balance: 2000,
    blockedBalance: 0,
  });
  console.log('✅ USER2 creado: user2@gmail.com / valencia (saldo: Bs 2000)');

  console.log('✅ Seed completado exitosamente!');
  console.log('\n📋 NUEVAS CREDENCIALES DE PRUEBA:');
  console.log('👑 ADMIN:  admin@gmail.com / valencia');
  console.log('👤 USER1:  user1@gmail.com / valencia');
  console.log('👤 USER2:  user2@gmail.com / valencia');

  await app.close();
  process.exit(0);
}

seed().catch((error) => {
  console.error('❌ Error en seed:', error);
  process.exit(1);
});