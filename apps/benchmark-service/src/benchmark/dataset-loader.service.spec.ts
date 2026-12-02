import { createValidatedConfigService } from '@semcache/shared-config';
import { benchmarkEnvSchema } from '../config/benchmark.env';
import { DatasetLoaderService } from './dataset-loader.service';

describe('DatasetLoaderService', () => {
  const createLoader = () =>
    new DatasetLoaderService(
      createValidatedConfigService(benchmarkEnvSchema, { loadEnvFiles: false }),
    );

  it.each([
    [20, 8, 10, 2],
    [100, 40, 50, 10],
    [500, 200, 250, 50],
    [2000, 800, 1000, 200],
  ])(
    'loads dedicated dataset for %i requests with 40/50/10 split',
    (size, expectedBase, expectedPara, expectedHn) => {
      const loader = createLoader();
      const dataset = loader.getDataset(size);

      expect(dataset).toHaveLength(size);
      expect(dataset.filter((item) => item.type === 'base')).toHaveLength(expectedBase);
      expect(dataset.filter((item) => item.type === 'paraphrase')).toHaveLength(expectedPara);
      expect(dataset.filter((item) => item.type === 'hard_negative')).toHaveLength(expectedHn);

      if (size < 2000) {
        const order = { base: 0, paraphrase: 1, hard_negative: 2 } as const;
        for (let i = 1; i < dataset.length; i += 1) {
          expect(order[dataset[i - 1]!.type]).toBeLessThanOrEqual(order[dataset[i]!.type]);
        }
      }
    },
  );

  it('rejects unsupported dataset request counts', () => {
    const loader = createLoader();
    expect(() => loader.getDataset(50)).toThrow(/Unsupported benchmark request count/);
  });
});
