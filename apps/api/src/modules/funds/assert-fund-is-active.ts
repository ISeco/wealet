import { ConflictException } from '@nestjs/common';
import { Fund } from './entities/fund.entity';

// New movements (transactions, transfers) can only land in active funds.
// Archived = archivedAt set, whatever the reason.
export function assertFundIsActive(fund: Fund): void {
  if (fund.archivedAt !== null) {
    throw new ConflictException('Fund is archived');
  }
}
