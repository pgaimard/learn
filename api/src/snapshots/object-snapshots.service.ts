import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import type { SnapshotOrigin } from '../courses/snapshots/course-snapshot.entity.js';
import { MAX_SNAPSHOTS } from '../courses/snapshots/course-snapshots.service.js';
import {
  ObjectSnapshot,
  SnapshotObjectType,
} from './object-snapshot.entity.js';

// Objet dont on garde l'état.
export interface SnapshotTarget {
  type: SnapshotObjectType;
  id: number;
}

export interface ObjectSnapshotSummary {
  id: number;
  origin: SnapshotOrigin;
  label: string;
  createdAt: Date;
  // Faux pour l'inscription d'une création : il n'y a pas d'état d'avant à remettre.
  restorable: boolean;
}

// Instantanés des termes, des outils et des commandes. Chaque domaine décide de ce qu'est
// l'état de son objet et de la façon de le remettre ; ce service le garde et le retrouve.
@Injectable()
export class ObjectSnapshotsService {
  constructor(
    @InjectRepository(ObjectSnapshot)
    private readonly snapshots: Repository<ObjectSnapshot>,
  ) {}

  // Du plus récent au plus ancien, sans les états.
  list({ type, id }: SnapshotTarget): Promise<ObjectSnapshotSummary[]> {
    return this.snapshots.query<ObjectSnapshotSummary[]>(
      `SELECT id, origin, label, created_at AS "createdAt",
              state IS NOT NULL AS restorable
         FROM object_snapshots
        WHERE object_type = $1 AND object_id = $2
        ORDER BY id DESC`,
      [type, id],
    );
  }

  // État gardé par cet instantané de l'objet.
  async findState<State>(target: SnapshotTarget, id: number): Promise<State> {
    const snapshot = await this.snapshots.findOneBy({
      id,
      objectType: target.type,
      objectId: target.id,
    });
    if (!snapshot) {
      throw new NotFoundException('Cette version n’existe pas.');
    }
    if (snapshot.state === null) {
      throw new BadRequestException(
        'Cette version marque la création : il n’y a pas d’état antérieur à restaurer.',
      );
    }
    return snapshot.state as State;
  }

  // Garde l'état donné, à prendre avant de modifier l'objet, puis ne conserve que les plus
  // récents de cette origine. À appeler dans la transaction de l'écriture.
  async take(
    manager: EntityManager,
    target: SnapshotTarget,
    origin: SnapshotOrigin,
    label: string,
    state: object,
  ): Promise<void> {
    await this.insert(manager, target, origin, label, state);
    await manager.query(
      `DELETE FROM object_snapshots
        WHERE object_type = $1 AND object_id = $2 AND origin = $3
          AND state IS NOT NULL
          AND id NOT IN (SELECT id FROM object_snapshots
                          WHERE object_type = $1 AND object_id = $2 AND origin = $3
                            AND state IS NOT NULL
                          ORDER BY id DESC
                          LIMIT $4)`,
      [target.type, target.id, origin, MAX_SNAPSHOTS[origin]],
    );
  }

  // Inscrit la création d'un objet par l'IA : une version sans état antérieur, que la
  // rotation des instantanés n'efface pas.
  recordCreation(
    manager: EntityManager,
    target: SnapshotTarget,
    label: string,
  ): Promise<void> {
    return this.insert(manager, target, 'ai', label, null);
  }

  // États encore gardés pour cet objet : ce qu'ils référencent ne doit pas être effacé.
  async statesOf<State>(
    manager: EntityManager,
    target: SnapshotTarget,
  ): Promise<State[]> {
    const snapshots = await manager.findBy(ObjectSnapshot, {
      objectType: target.type,
      objectId: target.id,
    });
    return snapshots
      .map((snapshot) => snapshot.state)
      .filter((state) => state !== null) as State[];
  }

  // Les instantanés d'un objet sont supprimés avec lui.
  async removeFor(
    manager: EntityManager,
    target: SnapshotTarget,
  ): Promise<void> {
    await manager.delete(ObjectSnapshot, {
      objectType: target.type,
      objectId: target.id,
    });
  }

  private async insert(
    manager: EntityManager,
    target: SnapshotTarget,
    origin: SnapshotOrigin,
    label: string,
    state: object | null,
  ): Promise<void> {
    await manager.save(
      manager.create(ObjectSnapshot, {
        objectType: target.type,
        objectId: target.id,
        origin,
        label,
        state: state as Record<string, unknown> | null,
      }),
    );
  }
}
