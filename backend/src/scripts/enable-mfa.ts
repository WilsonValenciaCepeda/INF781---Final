import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as speakeasy from 'speakeasy';
import * as QRCode from 'qrcode';

async function enableMfa() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const dataSource = app.get(DataSource);

  const userRepo = dataSource.getRepository('User');
  
  // Buscar usuario (cambia el email según necesites)
  const user = await userRepo.findOne({ where: { email: 'user1@gmail.com' } });
  if (!user) {
    console.log('❌ Usuario no encontrado');
    process.exit(1);
  }

  // Generar secreto TOTP
  const secret = speakeasy.generateSecret({
    name: `SecureWallet:${user.email}`,
    issuer: 'SecureWallet',
  });

  // Guardar secreto en la base de datos
  user.mfaSecret = secret.base32;
  user.mfaEnabled = true;
  await userRepo.save(user);

  // Generar código QR en base64
  const qrCode = await QRCode.toDataURL(secret.otpauth_url);

  console.log('✅ MFA habilitado para:', user.email);
  console.log('📋 Secreto TOTP (copia esto si no puedes escanear el QR):', secret.base32);
  console.log('\n📱 ESCANEA ESTE QR CON GOOGLE AUTHENTICATOR:');
  console.log(qrCode);
  console.log('\n🔗 O usa este enlace para generar el QR:');
  console.log(secret.otpauth_url);
  console.log('\n📋 Después de escanear, la app generará códigos de 6 dígitos cada 30 segundos.');
  console.log('🔑 Usa esos códigos para las transferencias > 500 Bs');

  await app.close();
  process.exit(0);
}

enableMfa().catch(console.error);