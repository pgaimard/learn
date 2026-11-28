import { MigrationInterface, QueryRunner } from 'typeorm';

// Un billet d'envoi d'image porte le texte alternatif annoncé à sa demande.
export class AddUploadTicketAltText1796900000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE upload_tickets ADD COLUMN alt_text text',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE upload_tickets DROP COLUMN alt_text');
  }
}
