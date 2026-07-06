import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';

export async function seedDatabase(dataSource: DataSource) {
  const userRepo = dataSource.getRepository('User');
  const walletRepo = dataSource.getRepository('Wallet');

  const adminPassword = await bcrypt.hash('Admin123!@#', 12);
  const admin = await userRepo.save({
    fullName: 'Administrador',
    email: 'admin@securewallet.com',
    ci: '123456789',
    phone: '70000000',
    passwordHash: adminPassword,
    role: 'ADMIN',
    status: 'ACTIVE',
  });

  await walletRepo.save({
    user: admin,
    balance: 0,
    blockedBalance: 0,
  });

  const users = [];
  for (let i = 1; i <= 2; i++) {
    const password = await bcrypt.hash(`User${i}123!@#`, 12);
    const user = await userRepo.save({
      fullName: `Usuario ${i}`,
      email: `user${i}@securewallet.com`,
      ci: `12345678${i}`,
      phone: `7000000${i}`,
      passwordHash: password,
      role: 'USER',
      status: 'ACTIVE',
    });

    await walletRepo.save({
      user: user,
      balance: i * 1000,
      blockedBalance: 0,
    });
    users.push(user);
  }

  console.log('✅ Seed data created successfully');
  return { admin, users };
}