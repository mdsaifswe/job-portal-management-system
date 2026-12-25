import 'dotenv/config';
import process from 'node:process';

// Provide fallback env vars only for route introspection (no DB connection made)
process.env.DATABASE_URL ??= 'postgresql://localhost:5432/jobportal_dev';
process.env.JWT_SECRET ??= 'route-verification-placeholder-secret-key';

const { default: app } = await import('../src/app.js');
const { openApiSpec } = await import('../src/docs/openapi.js');

function extractRoutes(stack, prefix = '') {
  const routes = [];

  for (const layer of stack) {
    if (layer.route) {
      const routePath = normalizePath(`${prefix}${layer.route.path}`);
      const methods = Object.keys(layer.route.methods).map((m) => m.toUpperCase());
      for (const method of methods) {
        routes.push({ method, path: routePath });
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      const mountPath = extractMountPath(layer.regexp);
      routes.push(...extractRoutes(layer.handle.stack, `${prefix}${mountPath}`));
    }
  }

  return routes;
}

function extractMountPath(regexp) {
  if (!regexp || regexp.fast_slash) {
    return '';
  }
  const source = regexp.source
    .replace('^\\/', '/')
    .replace('\\/?(?=\\/|$)', '')
    .replace(/\\\//g, '/')
    .replace(/\(\?:\(\[\^\/]\+\?\)\)/g, ':param');
  return source === '/' ? '' : source;
}

function normalizePath(p) {
  const cleaned = p.replace(/\/+/g, '/').replace(/\/$/, '');
  return cleaned || '/';
}

function toOpenApiPath(expressPath) {
  return expressPath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

const registeredApiRoutes = extractRoutes(app._router.stack)
  .filter((r) => r.path.startsWith('/api') && !r.path.startsWith('/api-docs'))
  .sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));

const documentedRoutes = [];
for (const [docPath, methods] of Object.entries(openApiSpec.paths)) {
  for (const method of Object.keys(methods)) {
    documentedRoutes.push({ method: method.toUpperCase(), path: docPath });
  }
}

const docSet = new Set(documentedRoutes.map((r) => `${r.method} ${r.path}`));
const regSet = new Set(registeredApiRoutes.map((r) => `${r.method} ${toOpenApiPath(r.path)}`));

const undocumented = registeredApiRoutes.filter((r) => !docSet.has(`${r.method} ${toOpenApiPath(r.path)}`));
const phantomDocs = documentedRoutes.filter((r) => !regSet.has(`${r.method} ${r.path}`));

console.log(`Registered REST API endpoints: ${registeredApiRoutes.length}`);
console.log(`Documented OpenAPI endpoints:  ${documentedRoutes.length}`);
console.log('');
for (const route of registeredApiRoutes) {
  const docStatus = docSet.has(`${route.method} ${toOpenApiPath(route.path)}`) ? 'DOCUMENTED' : 'MISSING';
  console.log(`  ${route.method.padEnd(7)} ${route.path.padEnd(50)} [${docStatus}]`);
}

if (undocumented.length > 0 || phantomDocs.length > 0) {
  console.error('\nMismatch detected between registered routes and OpenAPI spec!');
  if (undocumented.length > 0) {
    console.error('Undocumented:', undocumented);
  }
  if (phantomDocs.length > 0) {
    console.error('Phantom docs:', phantomDocs);
  }
  process.exit(1);
}

console.log('\n100% route-to-OpenAPI coverage verified.');
process.exit(0);
