import fs from 'node:fs/promises';
import path from 'node:path';

const payload = JSON.parse(process.argv[2] ?? '{}');
const outputPath = payload?.task?.outputs?.[0];
const inputPath = payload?.task?.inputs?.[0];

if (!payload.workspaceDir) {
    throw new Error('mockRunnerCli requires payload.workspaceDir');
}

if (!outputPath) {
    throw new Error('mockRunnerCli requires at least one output path');
}

await fs.mkdir(path.dirname(outputPath), { recursive: true });

if (outputPath.endsWith('package-summary.txt')) {
    const packageJsonPath = path.join(payload.workspaceDir, 'package.json');
    const packageJson = JSON.parse(await fs.readFile(packageJsonPath, 'utf8'));
    const summary = `${packageJson.name}@${packageJson.version}`;

    await fs.writeFile(outputPath, `${summary}\n`, 'utf8');
    process.stdout.write(summary);
    process.exit(0);
}

if (outputPath.endsWith('context-check.txt')) {
    if (!inputPath) {
        throw new Error('context-check task requires an input path');
    }

    const summary = (await fs.readFile(inputPath, 'utf8')).trim();
    const readme = await fs.readFile(path.join(payload.workspaceDir, 'README.md'), 'utf8');
    const readmeLineCount = readme.split('\n').length;
    const evaluation = `context:${summary}|readmeLines:${readmeLineCount}`;

    await fs.writeFile(outputPath, `${evaluation}\n`, 'utf8');
    process.stdout.write(evaluation);
    process.exit(0);
}

if (outputPath.endsWith('combined-context.txt')) {
    const summaryPath = payload?.task?.inputs?.[0];
    const contextPath = payload?.task?.inputs?.[1];

    if (!summaryPath || !contextPath) {
        throw new Error('combined-context task requires two input paths');
    }

    const summary = (await fs.readFile(summaryPath, 'utf8')).trim();
    const context = (await fs.readFile(contextPath, 'utf8')).trim();
    const combined = `combined:${summary}|${context}`;

    await fs.writeFile(outputPath, `${combined}\n`, 'utf8');
    process.stdout.write(combined);
    process.exit(0);
}

throw new Error(`mockRunnerCli does not support output path: ${outputPath}`);
