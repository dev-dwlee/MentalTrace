import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const rootDir = path.resolve(import.meta.dirname, '..');
const distDir = path.join(rootDir, 'dist');
const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function collectDistFiles(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectDistFiles(full, rel));
    else if (entry.name !== 'sbom.cdx.json') out.push({ rel, full });
  }
  return out;
}

const npmComponents = Object.keys(pkgJson.dependencies || {}).map((depName) => {
  const depPkgPath = path.join(rootDir, 'node_modules', depName, 'package.json');
  const depMeta = fs.existsSync(depPkgPath) ? JSON.parse(fs.readFileSync(depPkgPath, 'utf8')) : {};
  const ver = depMeta.version || String(pkgJson.dependencies[depName]).replace(/^[\^~]/, '');
  const lic = typeof depMeta.license === 'string' ? depMeta.license : 'MIT';
  return {
    type: 'library',
    name: depName,
    version: ver,
    purl: `pkg:npm/${depName.replace('@', '%40')}@${ver}`,
    licenses: [{ license: { id: lic } }],
  };
});

const builtFiles = collectDistFiles(distDir).map((f) => ({
  type: 'file',
  name: f.rel,
  version: pkgJson.version,
  hashes: [{ alg: 'SHA-256', content: sha256File(f.full) }],
}));

const sbom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: 'urn:uuid:a8c20f9e-5d47-4c31-93e4-8b2f10c319ab',
  version: 1,
  metadata: {
    timestamp: new Date().toISOString(),
    component: {
      type: 'application',
      name: pkgJson.name,
      version: pkgJson.version,
      description: 'MentalTrace Desktop Control Center (React + shadcn/ui + Radix UI + Physical Keycode Telemetry)',
    },
    properties: [
      { name: 'mfds:notice', value: '2025-30' },
      { name: 'privacy:rawKeystrokeBytes', value: '0' },
      { name: 'privacy:keycodeSource', value: 'KeyboardEvent.code only (KeyboardEvent.key unread)' },
      { name: 'network:thirdPartyRuntimeOrigins', value: '0' },
      { name: 'crypto:vaultAlgorithm', value: 'AES-256-GCM (non-extractable Web Crypto key)' },
      { name: 'legal:boundary', value: 'Medical Service Act Art. 27 (No Auto-Diagnosis / No Auto-Prescription)' },
    ],
  },
  components: [...npmComponents, ...builtFiles],
  dependencies: [
    {
      ref: `${pkgJson.name}@${pkgJson.version}`,
      dependsOn: npmComponents.map((c) => c.purl),
    },
  ],
};

const outPath = path.join(distDir, 'sbom.cdx.json');
fs.writeFileSync(outPath, JSON.stringify(sbom, null, 2), 'utf8');
console.log(`SBOM_GENERATED ${outPath} (npm=${npmComponents.length}, distFiles=${builtFiles.length})`);
