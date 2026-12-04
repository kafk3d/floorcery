import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
await mkdir(resolve(root, 'public/docs'), { recursive: true });
await copyFile(resolve(root, 'docs/AGENT_GUIDE.md'), resolve(root, 'public/agents.md'));
await copyFile(resolve(root, 'docs/MCP.md'), resolve(root, 'public/docs/mcp.md'));
const guide = await readFile(resolve(root, 'docs/AGENT_GUIDE.md'), 'utf8');
const protocol = await readFile(resolve(root, 'docs/MCP.md'), 'utf8');
await writeFile(resolve(root, 'public/llms-full.txt'), `${guide}\n\n${protocol}`);
