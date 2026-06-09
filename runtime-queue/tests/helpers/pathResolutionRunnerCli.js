import fs from 'node:fs/promises';
import path from 'node:path';

const payload = JSON.parse(process.argv[2] ?? '{}');
const outputPath = payload?.task?.outputs?.[0];

if (!outputPath) {
    throw new Error('pathResolutionRunnerCli requires at least one output path');
}

await fs.mkdir(path.dirname(outputPath), { recursive: true });

const content = JSON.stringify({
    workspaceDir: payload.workspaceDir,
    inputs: payload?.task?.inputs ?? [],
    outputs: payload?.task?.outputs ?? [],
}, null, 2);

await fs.writeFile(outputPath, `${content}\n`, 'utf8');
process.stdout.write(outputPath);
