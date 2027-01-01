import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createFetchServer, isFetchServer } from './recipe-fetch-service.mjs';
import { writeVersionFile } from './write-version.mjs';

const port = Number(process.env.RECIPE_FETCH_PORT || 9286);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ngBin = join(root, 'node_modules', '@angular', 'cli', 'bin', 'ng.js');

const fetchServer = createFetchServer();
let ownsFetchServer = false;

function startServe() {
  writeVersionFile();
  const serve = spawn(process.execPath, [ngBin, 'serve', ...process.argv.slice(2)], {
    stdio: 'inherit',
    cwd: root,
  });

  function shutdown() {
    if (ownsFetchServer) fetchServer.close();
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
}

fetchServer.on('error', async (error) => {
  if (error.code === 'EADDRINUSE' && (await isFetchServer(port))) {
    console.log(`recipe-fetch already listening on http://127.0.0.1:${port}; reusing it`);
    startServe();
    return;
  }
  console.error(
    error.code === 'EADDRINUSE' ? `Port ${port} is in use by another process.` : error.message,
  );
  process.exit(1);
});

fetchServer.listen(port, '127.0.0.1', () => {
  ownsFetchServer = true;
  console.log(`recipe-fetch listening on http://127.0.0.1:${port}`);
  startServe();
});
