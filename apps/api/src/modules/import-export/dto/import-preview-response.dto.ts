import { ImportRowDto } from './import-row.dto';

export class OpeningBalanceDto {
  sheet: string;
  fundName: string;
  amount: string;
}

export class ParseErrorDto {
  sheet: string;
  cell: string;
  message: string;
}

export class ImportPreviewResponseDto {
  rows: ImportRowDto[];
  openingBalances: OpeningBalanceDto[];
  unknownFunds: string[];
  // Names from the file that match only an archived fund (they are also in
  // unknownFunds: the import creates a new active fund for them).
  archivedFundMatches: string[];
  errors: ParseErrorDto[];
  needsYear: boolean;
}
