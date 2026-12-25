import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = resolve(root, '.codex'),
  file = resolve(directory, 'config.toml');
let previous = '';
try {
  previous = await readFile(file, 'utf8');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
if (/\[mcp_servers\.floorcery\]/.test(previous)) {
  console.log('Floorcery is already registered in this project’s Codex configuration.');
} else {
  const config = `\n[mcp_servers.floorcery]\ncommand = ${JSON.stringify(process.execPath)}\nargs = ${JSON.stringify([resolve(root, 'mcp/server.mjs')])}\nstartup_timeout_sec = 10\ntool_timeout_sec = 60\n`;
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(file, previous + config, { mode: 0o600 });
  console.log(
    'Registered Floorcery in .codex/config.toml. Reconnect MCP or open a new Codex session, start npm run dev, and enable agents in the editor.',
  );
}
