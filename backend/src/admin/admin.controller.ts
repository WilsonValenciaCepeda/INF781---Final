import { Controller, Get, Patch, Param, Body, UseGuards, Query, Request } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, AccountStatus } from '../users/user.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('admin') 
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(
    @InjectRepository(User)
    private userRepo: Repository<User>,
    @InjectRepository(AuditLog)
    private auditLogRepo: Repository<AuditLog>,
  ) {}

  @Get('users')
  async getUsers(
    @Query('page') page: string = '1',
    @Query('limit') limit: string = '20',
  ) {
    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 20;

    const [items, total] = await this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.wallet', 'wallet')
      .orderBy('user.createdAt', 'DESC')
      .skip((pageNum - 1) * limitNum)
      .take(limitNum)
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
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    };
  }

  @Patch('users/:id/block')
  async toggleBlockUser(
    @Param('id') id: string,
    @Body() body: { blocked: boolean },
  ) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) {
      throw new Error('Usuario no encontrado');
    }

    if (user.role === 'ADMIN') {
      throw new Error('No se puede bloquear a un administrador');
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
  async getAuditLogs(
    @Query('page') page: string = '1',
    @Query('limit') limit: string = '20',
  ) {
    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 20;

    const [items, total] = await this.auditLogRepo
      .createQueryBuilder('log')
      .leftJoinAndSelect('log.user', 'user')
      .orderBy('log.createdAt', 'DESC')
      .skip((pageNum - 1) * limitNum)
      .take(limitNum)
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
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    };
  }
}