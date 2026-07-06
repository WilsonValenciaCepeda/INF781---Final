import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as speakeasy from 'speakeasy';

async function showSecret() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  const userRepo = dataSource.getRepository('User');
  const user = await userRepo.findOne({ where: { email: 'user1@gmail.com' } });

  if (!user) {
    console.log('❌ Usuario no encontrado');
    process.exit(1);
  }

  let secret = user.mfaSecret;

  if (!secret) {
    // Generar nuevo secreto
    const newSecret = speakeasy.generateSecret({
      name: `SecureWallet:${user.email}`,
      issuer: 'SecureWallet',
    });
    secret = newSecret.base32;
    user.mfaSecret = secret;
    user.mfaEnabled = true;
    await userRepo.save(user);
    console.log('✅ MFA habilitado para:', user.email);
  } else {
    console.log('✅ MFA ya está habilitado para:', user.email);
  }

  console.log('\n========================================');
  console.log('📋 TU SECRETO TOTP ES:');
  console.log(`   ${secret}`);
  console.log('========================================');
  console.log('\n📱 En Google Authenticator:');
  console.log('   1. Toca el "+"');
  console.log('   2. Selecciona "Ingresar clave de configuración"');
  console.log(`   3. Nombre: SecureWallet:${user.email}`);
  console.log(`   4. Clave: ${secret}`);
  console.log('   5. Toca "Agregar"');
  console.log('\n✅ Después, la app te mostrará códigos de 6 dígitos');
  console.log('🔑 Usa esos códigos para transferencias > 500 Bs');

  await app.close();
  process.exit(0);
}

showSecret().catch(console.error);