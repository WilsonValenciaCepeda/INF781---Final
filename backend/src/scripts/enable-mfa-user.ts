import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as speakeasy from 'speakeasy';

async function enableMfaForUser() {
  // Obtener email de los argumentos
  const email = process.argv[2] || 'user1@gmail.com';
  
  console.log(`📱 Habilitando MFA para: ${email}`);
  
  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  const userRepo = dataSource.getRepository('User');
  const user = await userRepo.findOne({ where: { email } });

  if (!user) {
    console.log(`❌ Usuario "${email}" no encontrado`);
    console.log('📋 Usuarios disponibles:');
    const allUsers = await userRepo.find({ select: ['email'] });
    allUsers.forEach(u => console.log(`   - ${u.email}`));
    await app.close();
    process.exit(1);
  }

  // Si ya tiene MFA, mostrar el secreto existente
  if (user.mfaSecret) {
    console.log(`✅ MFA ya está habilitado para: ${user.email}`);
    console.log('📋 Tu SECRETO TOTP es:');
    console.log(`   ${user.mfaSecret}`);
    console.log('\n📱 En Google Authenticator, usa este secreto para agregar la cuenta.');
    console.log(`   1. Toca el "+"`);
    console.log(`   2. Selecciona "Ingresar clave de configuración"`);
    console.log(`   3. Nombre: SecureWallet:${user.email}`);
    console.log(`   4. Clave: ${user.mfaSecret}`);
    console.log(`   5. Toca "Agregar"`);
    await app.close();
    process.exit(0);
  }

  // Generar nuevo secreto
  const secret = speakeasy.generateSecret({
    name: `SecureWallet:${user.email}`,
    issuer: 'SecureWallet',
  });

  user.mfaSecret = secret.base32;
  user.mfaEnabled = true;
  await userRepo.save(user);

  console.log(`✅ MFA habilitado para: ${user.email}`);
  console.log('\n========================================');
  console.log('📋 TU SECRETO TOTP ES:');
  console.log(`   ${secret.base32}`);
  console.log('========================================');
  console.log('\n📱 En Google Authenticator:');
  console.log('   1. Toca el "+"');
  console.log('   2. Selecciona "Ingresar clave de configuración"');
  console.log(`   3. Nombre: SecureWallet:${user.email}`);
  console.log(`   4. Clave: ${secret.base32}`);
  console.log('   5. Toca "Agregar"');
  console.log('\n✅ Después, la app te mostrará códigos de 6 dígitos');
  console.log(`🔑 Usa esos códigos para transferencias > 500 Bs con ${user.email}`);

  await app.close();
  process.exit(0);
}

enableMfaForUser().catch((error) => {
  console.error('❌ Error:', error.message);
  process.exit(1);
});