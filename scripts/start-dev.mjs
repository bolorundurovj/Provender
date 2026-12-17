import { spawn } from 'node:child_process';
import { createFetchServer } from './recipe-fetch-service.mjs';

const port = Number(process.env.RECIPE_FETCH_PORT || 9286);
const fetchServer = createFetchServer();
fetchServer.listen(port, '127.0.0.1', () => {
  console.log(`recipe-fetch listening on http://127.0.0.1:${port}`);
});

const serve = spawn('npx', ['ng', 'serve', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: true,
});

function shutdown() {
  fetchServer.close();
  if (!serve.killed) serve.kill();
}

serve.on('exit', (code) => {
  shutdown();
  process.exit(code ?? 0);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    shutdown();
    process.exit(0);
  });
}
