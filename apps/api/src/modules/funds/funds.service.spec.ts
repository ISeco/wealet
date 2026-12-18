import { ConflictException, NotFoundException } from '@nestjs/common';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { DataSource, Repository } from 'typeorm';
import { FundsService } from './funds.service';
import { assertFundIsActive } from './assert-fund-is-active';
import { Fund, FundClassification } from './entities/fund.entity';
import { FundArchiveReason } from './enums/fund-archive-reason.enum';
import { FundPresetType } from './enums/fund-preset.enum';
import { HealthService } from '../health/health.service';
import { HealthFramework } from '../health/entities/health-profile.entity';

describe('FundsService', () => {
  let fundsService: FundsService;
  let fundsRepository: jest.Mocked<Repository<Fund>>;
  let dataSource: jest.Mocked<DataSource>;
  let healthService: { provisionFrameworkFunds: jest.Mock };

  const buildFund = (overrides: Partial<Fund> = {}): Fund =>
    ({
      id: 'fund-1',
      userId: 'user-1',
      name: 'Operativa',
      classification: FundClassification.AVAILABLE,
      color: null,
      isOperative: true,
      countsForRunway: false,
      frameworkSlot: null,
      archivedAt: null,
      archiveReason: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    }) as Fund;

  beforeEach(async () => {
    healthService = { provisionFrameworkFunds: jest.fn() };

    const module = await Test.createTestingModule({
      providers: [
        FundsService,
        {
          provide: getRepositoryToken(Fund),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            create: jest.fn((entity) => entity),
            save: jest.fn(),
            delete: jest.fn(),
          },
        },
        {
          provide: getDataSourceToken(),
          useValue: {
            query: jest.fn(),
            transaction: jest.fn(),
          },
        },
        { provide: HealthService, useValue: healthService },
      ],
    }).compile();

    fundsService = module.get(FundsService);
    fundsRepository = module.get(getRepositoryToken(Fund));
    dataSource = module.get(getDataSourceToken());
  });

  describe('findAllWithBalances', () => {
    it('returns an empty array without querying balances when the user has no funds', async () => {
      fundsRepository.find.mockResolvedValue([]);

      const result = await fundsService.findAllWithBalances('user-1');

      expect(result).toEqual([]);
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('joins fund metadata with the single aggregated balance query', async () => {
      const fundWithMovements = buildFund({ id: 'fund-1' });
      const fundWithoutMovements = buildFund({ id: 'fund-2', name: 'Reserva' });
      fundsRepository.find.mockResolvedValue([
        fundWithMovements,
        fundWithoutMovements,
      ]);
      dataSource.query.mockResolvedValue([
        { fund_id: 'fund-1', balance: '15000' },
      ]);

      const result = await fundsService.findAllWithBalances('user-1');

      expect(dataSource.query).toHaveBeenCalledTimes(1);
      expect(result).toEqual([
        { fund: fundWithMovements, balance: '15000' },
        { fund: fundWithoutMovements, balance: '0' },
      ]);
    });
  });

  describe('getBalanceForFund', () => {
    it('calculates derived balance: income - expense + incoming - outgoing', async () => {
      // income: 100000, expense: 30000, incoming: 20000, outgoing: 10000 → 80000
      dataSource.query.mockResolvedValue([{ balance: '80000' }]);

      const result = await fundsService.getBalanceForFund('user-1', 'fund-1');

      expect(result).toBe('80000');
    });

    it('returns 0 for a fund with no movements', async () => {
      dataSource.query.mockResolvedValue([{ balance: '0' }]);

      const result = await fundsService.getBalanceForFund('user-1', 'fund-1');

      expect(result).toBe('0');
    });
  });

  describe('remove', () => {
    it('archives the fund by setting archivedAt and isOperative=false', async () => {
      const fund = buildFund({ archivedAt: null, isOperative: true });
      fundsRepository.findOne.mockResolvedValue(fund);
      fundsRepository.save.mockImplementation((f) =>
        Promise.resolve(f as Fund),
      );
      dataSource.query.mockResolvedValue([{ fund_id: 'fund-1', balance: '0' }]);

      const result = await fundsService.remove('user-1', 'fund-1');

      expect(result.fund.archivedAt).toBeInstanceOf(Date);
      expect(result.fund.isOperative).toBe(false);
      expect(fundsRepository.save).toHaveBeenCalled();
    });

    it('sets archiveReason=deleted', async () => {
      fundsRepository.findOne.mockResolvedValue(buildFund());
      fundsRepository.save.mockImplementation((f) =>
        Promise.resolve(f as Fund),
      );
      dataSource.query.mockResolvedValue([]);

      const result = await fundsService.remove('user-1', 'fund-1');

      expect(result.fund.archiveReason).toBe(FundArchiveReason.DELETED);
    });

    it('rejects an active framework fund with 409 and does not save', async () => {
      fundsRepository.findOne.mockResolvedValue(
        buildFund({ frameworkSlot: '50_30_20:needs' }),
      );

      await expect(fundsService.remove('user-1', 'fund-1')).rejects.toThrow(
        new ConflictException('Framework funds cannot be deleted or archived'),
      );
      expect(fundsRepository.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when fund does not belong to the user', async () => {
      fundsRepository.findOne.mockResolvedValue(null);

      await expect(
        fundsService.remove('user-1', 'nonexistent'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('assertFundIsActive', () => {
    it('passes for an active fund', () => {
      expect(() => assertFundIsActive(buildFund())).not.toThrow();
    });

    it.each(Object.values(FundArchiveReason))(
      'throws 409 Fund is archived for a fund archived with reason %s',
      (reason) => {
        expect(() =>
          assertFundIsActive(
            buildFund({ archivedAt: new Date(), archiveReason: reason }),
          ),
        ).toThrow(new ConflictException('Fund is archived'));
      },
    );
  });

  describe('findActiveOrThrow', () => {
    it('returns the fund when it is active, scoped by userId', async () => {
      const fund = buildFund();
      fundsRepository.findOne.mockResolvedValue(fund);

      await expect(
        fundsService.findActiveOrThrow('user-1', 'fund-1'),
      ).resolves.toBe(fund);
      expect(fundsRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'fund-1', userId: 'user-1' },
      });
    });

    it('throws 404 when the fund does not exist for the user', async () => {
      fundsRepository.findOne.mockResolvedValue(null);

      await expect(
        fundsService.findActiveOrThrow('user-1', 'fund-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws 409 Fund is archived when the fund is archived', async () => {
      fundsRepository.findOne.mockResolvedValue(
        buildFund({
          archivedAt: new Date(),
          archiveReason: FundArchiveReason.ARCHIVED,
        }),
      );

      await expect(
        fundsService.findActiveOrThrow('user-1', 'fund-1'),
      ).rejects.toThrow(new ConflictException('Fund is archived'));
    });
  });

  describe('archive', () => {
    beforeEach(() => {
      fundsRepository.save.mockImplementation((f) =>
        Promise.resolve(f as Fund),
      );
      dataSource.query.mockResolvedValue([
        { fund_id: 'fund-1', balance: '500' },
      ]);
    });

    it('sets archivedAt, archiveReason=archived and isOperative=false, keeping the balance', async () => {
      fundsRepository.findOne.mockResolvedValue(buildFund());

      const result = await fundsService.archive('user-1', 'fund-1');

      expect(result.fund.archivedAt).toBeInstanceOf(Date);
      expect(result.fund.archiveReason).toBe(FundArchiveReason.ARCHIVED);
      expect(result.fund.isOperative).toBe(false);
      expect(result.balance).toBe('500');
    });

    it('rejects an active framework fund with 409', async () => {
      fundsRepository.findOne.mockResolvedValue(
        buildFund({ frameworkSlot: 'jars_eker:necessities' }),
      );

      await expect(fundsService.archive('user-1', 'fund-1')).rejects.toThrow(
        new ConflictException('Framework funds cannot be deleted or archived'),
      );
      expect(fundsRepository.save).not.toHaveBeenCalled();
    });

    it('leaves an already archived fund unchanged', async () => {
      const archivedAt = new Date('2026-01-01');
      fundsRepository.findOne.mockResolvedValue(
        buildFund({
          archivedAt,
          archiveReason: FundArchiveReason.DELETED,
          isOperative: false,
        }),
      );

      const result = await fundsService.archive('user-1', 'fund-1');

      expect(result.fund.archivedAt).toBe(archivedAt);
      expect(result.fund.archiveReason).toBe(FundArchiveReason.DELETED);
      expect(fundsRepository.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for a fund of another user', async () => {
      fundsRepository.findOne.mockResolvedValue(null);

      await expect(fundsService.archive('user-1', 'fund-x')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('restore', () => {
    beforeEach(() => {
      fundsRepository.save.mockImplementation((f) =>
        Promise.resolve(f as Fund),
      );
      dataSource.query.mockResolvedValue([]);
    });

    it('reactivates an archived fund: archivedAt and reason null, isOperative true', async () => {
      fundsRepository.findOne.mockResolvedValue(
        buildFund({
          archivedAt: new Date(),
          archiveReason: FundArchiveReason.ARCHIVED,
          isOperative: false,
        }),
      );

      const result = await fundsService.restore('user-1', 'fund-1');

      expect(result.fund.archivedAt).toBeNull();
      expect(result.fund.archiveReason).toBeNull();
      expect(result.fund.isOperative).toBe(true);
      expect(result.balance).toBe('0');
    });

    it.each([
      ['active', null, null],
      ['deleted', new Date(), FundArchiveReason.DELETED],
      ['framework_switch', new Date(), FundArchiveReason.FRAMEWORK_SWITCH],
    ])(
      'rejects a %s fund with 409',
      async (_label, archivedAt, archiveReason) => {
        fundsRepository.findOne.mockResolvedValue(
          buildFund({ archivedAt, archiveReason }),
        );

        await expect(fundsService.restore('user-1', 'fund-1')).rejects.toThrow(
          new ConflictException('Only archived funds can be restored'),
        );
        expect(fundsRepository.save).not.toHaveBeenCalled();
      },
    );
  });

  describe('createPreset', () => {
    it('delegates to HealthService.provisionFrameworkFunds with the mapped framework', async () => {
      const provisionedFunds = [buildFund({ name: 'Necesidades' })];
      healthService.provisionFrameworkFunds.mockResolvedValue(provisionedFunds);

      const result = await fundsService.createPreset('user-1', {
        preset: FundPresetType.RULE_50_30_20,
      });

      expect(healthService.provisionFrameworkFunds).toHaveBeenCalledWith(
        'user-1',
        HealthFramework.FIFTY_THIRTY_TWENTY,
      );
      expect(result).toEqual(provisionedFunds);
    });
  });
});
