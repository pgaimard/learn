import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../projects/project.entity.js';
import { UeService } from '../ue/ue.service.js';
import { FileOwner } from './file-owner.js';

// Retrouve le propriétaire désigné par une adresse : une UE par son code, un projet par
// son numéro.
@Injectable()
export class FileOwnersService {
  constructor(
    private readonly ueService: UeService,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
  ) {}

  async ofUe(code: string): Promise<FileOwner> {
    const ue = await this.ueService.findByCode(code);
    return { ueId: ue.id, projectId: null };
  }

  async ofProject(id: number): Promise<FileOwner> {
    if (!(await this.projects.existsBy({ id }))) {
      throw new NotFoundException('Ce projet n’existe pas.');
    }
    return { ueId: null, projectId: id };
  }
}
