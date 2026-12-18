import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddArchiveReasonToFunds1783600000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Why a fund left the active lists: 'deleted' (DELETE, not restorable),
    // 'archived' (user archive, restorable) or 'framework_switch' (outgoing
    // framework-slot fund, reactivated by provisionFrameworkFunds).
    // archived_at keeps its meaning; this column only qualifies it.
    await queryRunner.query(
      `ALTER TABLE "funds" ADD COLUMN "archive_reason" text NULL`,
    );

    // Backfill: before this release the only ways to archive a fund were
    // DELETE and a framework switch. Slot funds archived so far came from a
    // switch; own funds from DELETE. Active funds keep NULL.
    await queryRunner.query(`
      UPDATE "funds"
      SET "archive_reason" = CASE
        WHEN "framework_slot" IS NOT NULL THEN 'framework_switch'
        ELSE 'deleted'
      END
      WHERE "archived_at" IS NOT NULL
    `);

    await queryRunner.query(
      `ALTER TABLE "funds" ADD CONSTRAINT "CHK_funds_archive_reason_value"
       CHECK ("archive_reason" IN ('deleted', 'archived', 'framework_switch'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "funds" ADD CONSTRAINT "CHK_funds_archive_reason_iff_archived"
       CHECK (("archived_at" IS NULL) = ("archive_reason" IS NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "funds" DROP CONSTRAINT IF EXISTS "CHK_funds_archive_reason_iff_archived"`,
    );
    await queryRunner.query(
      `ALTER TABLE "funds" DROP CONSTRAINT IF EXISTS "CHK_funds_archive_reason_value"`,
    );
    await queryRunner.query(
      `ALTER TABLE "funds" DROP COLUMN IF EXISTS "archive_reason"`,
    );
  }
}
