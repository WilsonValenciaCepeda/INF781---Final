import { Controller, Get, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, AccountStatus } from '../users/user.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Transaction } from '../transactions/transaction.entity';

@Controller('api/v1/admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminController {
  constructor(
    @InjectRepository(User)
    private userRepo: Repository<User>,
    @InjectRepository(AuditLog)
    private auditLogRepo: Repository<AuditLog>,
    @InjectRepository(Transaction)
    private transactionRepo: Repository<Transaction>,
  ) {}

  @Get('users')
  async getUsers(@Query() query: { page?: number; limit?: number; search?: string }) {
    const page = query.page || 1;
    const limit = query.limit || 20;

    const qb = this.userRepo.createQueryBuilder('user')
      .leftJoinAndSelect('user.wallet', 'wallet')
      .orderBy('user.createdAt', 'DESC');

    if (query.search) {
      qb.where('user.email LIKE :search', { search: `%${query.search}%` })
        .orWhere('user.fullName LIKE :search', { search: `%${query.search}%` });
    }

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items: items.map(u => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        ci: u.ci,
        phone: u.phone,
        role: u.role,
        status: u.status,
        balance: u.wallet?.balance || 0,
        mfaEnabled: u.mfaEnabled,
        createdAt: u.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  @Patch('users/:id/block')
  async toggleBlockUser(@Param('id') id: string, @Body() body: { blocked: boolean }) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (user.role === 'ADMIN') {
      throw new BadRequestException('No se puede bloquear a un administrador');
    }

    user.status = body.blocked ? AccountStatus.BLOCKED : AccountStatus.ACTIVE;
    await this.userRepo.save(user);

    return {
      message: `Usuario ${body.blocked ? 'bloqueado' : 'desbloqueado'} exitosamente`,
      userId: user.id,
      status: user.status,
    };
  }

  @Get('audit-logs')
  async getAuditLogs(@Query() query: { page?: number; limit?: number; userId?: string }) {
    const page = query.page || 1;
    const limit = query.limit || 20;

    const qb = this.auditLogRepo.createQueryBuilder('log')
      .leftJoinAndSelect('log.user', 'user')
      .orderBy('log.createdAt', 'DESC');

    if (query.userId) {
      qb.where('log.userId = :userId', { userId: query.userId });
    }

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items: items.map(l => ({
        id: l.id,
        action: l.action,
        user: l.user ? { id: l.user.id, email: l.user.email, fullName: l.user.fullName } : null,
        details: l.details,
        ipAddress: l.ipAddress,
        userAgent: l.userAgent,
        createdAt: l.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}