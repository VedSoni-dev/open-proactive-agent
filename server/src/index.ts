import { serve } from '@hono/node-server';
import { config } from './config.ts';
import { app, discovery } from './app.ts';
import { recoverRuns } from './agent/runner.ts';
import { closeMcp, loadMcpTools } from './agent/tools/mcp.ts';
import { startRoutines } from './routines.ts';
import { startIdleReaper } from './computer/docker.ts';

function checkConfig() {
  const d = discovery();
  if (!d.auth.length) {
    console.error('No sign-in method is configured. Set OIDC_ISSUER, PROXY_AUTH, or DEV_AUTH=1 for local testing (see docs/03-auth.md).');
    process.exit(1);
  }
  if (config.auth.dev && config.production) {
    console.warn('\n  WARNING: DEV_AUTH is on with NODE_ENV=production. Anyone can sign in as anyone. Turn it off.\n');
  }
  if (!config.inference.apiKey && !/localhost|127\.0\.0\.1|host\.docker\.internal/.test(config.inference.baseUrl)) {
    console.warn('[inference] INFERENCE_API_KEY is empty; most gateways will refuse requests.');
  }
}

checkConfig();
await loadMcpTools();
startRoutines();
startIdleReaper();
recoverRuns();

const server = serve({ fetch: app.fetch, port: config.port }, () => {
  console.log(`Open Proactive Agent "${config.org.name}" listening on :${config.port}`);
  console.log(`  public URL  ${config.publicUrl}`);
  console.log(`  inference   ${config.inference.provider} · ${config.inference.model} · ${config.inference.baseUrl}`);
  console.log(`  sign-in     ${discovery().auth.map((a) => a.type).join(', ')}`);
  console.log(`  computer    ${config.computer.driver}`);
  console.log(`  join QR     ${config.publicUrl}/join`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    server.close();
    await closeMcp();
    process.exit(0);
  });
}
