import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateProjectDto } from './dto/create-project.dto.js';
import { UpdateProjectDto } from './dto/update-project.dto.js';
import { ProjectNoteImagesService } from './notes/images/project-note-images.service.js';
import { Project } from './project.entity.js';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly noteImages: ProjectNoteImagesService,
  ) {}

  // Tous les projets, archivés compris, par ordre alphabétique.
  findAll(): Promise<Project[]> {
    return this.projects
      .createQueryBuilder('project')
      .orderBy('lower(project.name)', 'ASC')
      .addOrderBy('project.id', 'ASC')
      .getMany();
  }

  async findOne(id: number): Promise<Project> {
    const project = await this.projects.findOneBy({ id });
    if (!project) {
      throw new NotFoundException('Ce projet n’existe pas.');
    }
    return project;
  }

  create(input: CreateProjectDto): Promise<Project> {
    return this.projects.save(this.projects.create(input));
  }

  async update(id: number, changes: UpdateProjectDto): Promise<Project> {
    const project = await this.findOne(id);
    const { archived, ...fields } = changes;
    this.projects.merge(project, fields);
    // Archiver un projet déjà archivé garde sa date d'archivage.
    if (archived === true) {
      project.archivedAt ??= new Date();
    } else if (archived === false) {
      project.archivedAt = null;
    }
    return this.projects.save(project);
  }

  async remove(id: number): Promise<void> {
    const project = await this.findOne(id);
    // Les lignes des images partent avec le projet ; leurs fichiers sont effacés ensuite.
    const images = await this.noteImages.findByProject(id);
    await this.projects.remove(project);
    await this.noteImages.removeFiles(images);
  }
}
