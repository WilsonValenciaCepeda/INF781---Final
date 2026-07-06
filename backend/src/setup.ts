import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';

async function setup() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  console.log('📦 Conectado a la base de datos');

  await dataSource.synchronize(true);
  console.log('✅ Tablas creadas/actualizadas');

  const userRepo = dataSource.getRepository('User');
  const walletRepo = dataSource.getRepository('Wallet');

  await walletRepo.delete({});
  await userRepo.delete({});
  console.log('🧹 Datos existentes eliminados');

  const adminPassword = await bcrypt.hash('Admin123!@#', 12);
  const admin = await userRepo.save({
    fullName: 'Administrador SecureWallet',
    email: 'admin@securewallet.com',
    ci: '123456789',
    phone: '70000000',
    passwordHash: adminPassword,
    role: 'ADMIN',
    status: 'ACTIVE',
    mfaEnabled: false,
    loginAttempts: 0,
  });
  await walletRepo.save({ userId: admin.id, balance: 0, blockedBalance: 0 });

  for (let i = 1; i <= 2; i++) {
    const password = await bcrypt.hash('User123!@#', 12);
    const user = await userRepo.save({
      fullName: `Usuario ${i}`,
      email: `user${i}@securewallet.com`,
      ci: `12345678${i}`,
      phone: `7000000${i}`,
      passwordHash: password,
      role: 'USER',
      status: 'ACTIVE',
      mfaEnabled: false,
      loginAttempts: 0,
    });
    await walletRepo.save({ userId: user.id, balance: i * 1000, blockedBalance: 0 });
  }

  console.log('✅ Setup completado!');
  console.log('📋 CREDENCIALES:');
  console.log('  ADMIN: admin@securewallet.com / Admin123!@#');
  console.log('  USER1: user1@securewallet.com / User123!@#');
  console.log('  USER2: user2@securewallet.com / User123!@#');

  await app.close();
  process.exit(0);
}

setup().catch((error) => {
  console.error('❌ Error en setup:', error);
  process.exit(1);
});