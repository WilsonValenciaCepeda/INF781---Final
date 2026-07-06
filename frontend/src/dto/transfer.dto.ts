import { IsEmail, IsString, IsNumber, Min, Max, IsOptional, Length } from 'class-validator';

export class CreateTransferDto {
  @IsString()
  @Length(3, 50)
  destinatario: string;

  @IsNumber()
  @Min(1)
  @Max(5000)
  monto: number;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  descripcion?: string;
}

export class RegisterDto {
  @IsString()
  @Length(3, 100)
  fullName: string;

  @IsString()
  @Length(5, 20)
  ci: string;

  @IsEmail()
  email: string;

  @IsString()
  @Length(8, 20)
  phone: string;

  @IsString()
  @Length(10, 50)
  password: string;
}