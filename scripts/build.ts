import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';
import { getPackageManagerRunCommand } from '@mnaoumov/typescript-dev-toolkit/package-manager';
import { execFromRoot } from '@mnaoumov/typescript-dev-toolkit/root';

await wrapCliTask(async () => {
  const BUILD_STEPS = [
    'build:clean',
    // Before the compile: the generated barrels are gitignored, so a fresh clone has none.
    'build:generate:indices',
    'build:compile',
    'build:lib',
    'build:types'
  ];

  for (const step of BUILD_STEPS) {
    await execFromRoot([...getPackageManagerRunCommand(), step]);
  }
});
