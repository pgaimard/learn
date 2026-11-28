import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { RequestUpdateDto } from './update.dto.js';
import { UpdateOverview, UpdatesService } from './updates.service.js';

// Mise à jour depuis l'écran d'administration : sous la session, jamais par l'accès de l'IA.
@Controller('updates')
export class UpdatesController {
  constructor(
    private readonly authService: AuthService,
    private readonly updates: UpdatesService,
  ) {}

  @Get()
  overview(): Promise<UpdateOverview> {
    return this.updates.overview();
  }

  @UseGuards(ThrottlerGuard)
  @Post('check')
  @HttpCode(HttpStatus.ACCEPTED)
  check(): Promise<void> {
    return this.updates.requestCheck();
  }

  // Une mise à jour redémarre l'application : le mot de passe est redemandé.
  @UseGuards(ThrottlerGuard)
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async update(
    @Body() body: RequestUpdateDto,
    @Req() request: Request,
  ): Promise<void> {
    // La garde globale garantit la présence de userId sur une route non publique.
    await this.authService.confirmPassword(
      request.session.userId as number,
      body.password,
    );
    await this.updates.requestUpdate(body.version);
  }
}
