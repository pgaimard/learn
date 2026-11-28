import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ObjectSnapshot } from './object-snapshot.entity.js';
import { ObjectSnapshotsService } from './object-snapshots.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ObjectSnapshot])],
  providers: [ObjectSnapshotsService],
  exports: [ObjectSnapshotsService],
})
export class SnapshotsModule {}
