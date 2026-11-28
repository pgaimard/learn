import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ObjectSnapshotSummary } from '../snapshots/object-snapshots.service.js';
import { CommandsService, CommandView } from './commands.service.js';
import { Tool } from './tool.entity.js';
import { ToolsService } from './tools.service.js';

// Un identifiant non numérique désigne une version qui n'existe pas.
const parseId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Cette version n’existe pas.'),
});

@Controller('tools/:toolId/snapshots')
export class ToolSnapshotsController {
  constructor(private readonly toolsService: ToolsService) {}

  @Get()
  findAll(
    @Param('toolId', parseId) toolId: number,
  ): Promise<ObjectSnapshotSummary[]> {
    return this.toolsService.listSnapshots(toolId);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @Param('toolId', parseId) toolId: number,
    @Param('id', parseId) id: number,
  ): Promise<Tool> {
    return this.toolsService.restoreSnapshot(toolId, id);
  }
}

@Controller('tools/:toolId/commands/:commandId/snapshots')
export class CommandSnapshotsController {
  constructor(private readonly commandsService: CommandsService) {}

  @Get()
  findAll(
    @Param('toolId', parseId) toolId: number,
    @Param('commandId', parseId) commandId: number,
  ): Promise<ObjectSnapshotSummary[]> {
    return this.commandsService.listSnapshots(toolId, commandId);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @Param('toolId', parseId) toolId: number,
    @Param('commandId', parseId) commandId: number,
    @Param('id', parseId) id: number,
  ): Promise<CommandView> {
    return this.commandsService.restoreSnapshot(toolId, commandId, id);
  }
}
