import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild-wasm';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const assetsDir = path.join(distDir, 'assets');
const publicDir = path.join(rootDir, 'public');

async function copyDir(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

const aliasAndCssPlugin = {
  name: 'alias-and-css',
  setup(build) {
    build.onResolve({ filter: /^@\// }, async (args) => {
      const target = path.join(rootDir, 'src', args.path.slice(2));
      const candidates = [
        target,
        `${target}.ts`,
        `${target}.tsx`,
        `${target}.js`,
        `${target}.jsx`,
        path.join(target, 'index.ts'),
        path.join(target, 'index.tsx'),
      ];
      for (const candidate of candidates) {
        try {
          const stat = await fs.stat(candidate);
          if (stat.isFile()) return { path: candidate };
        } catch {
          // continue
        }
      }
      return { errors: [{ text: `Cannot resolve alias path: ${args.path}` }] };
    });

    build.onResolve({ filter: /\.css$/ }, (args) => ({
      path: args.path,
      namespace: 'ignore-css',
    }));

    build.onLoad({ filter: /.*/, namespace: 'ignore-css' }, () => ({
      contents: '',
      loader: 'js',
    }));
  },
};

async function main() {
  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(assetsDir, { recursive: true });

  // 1. Copy public/* -> dist/
  await copyDir(publicDir, distDir);

  // 2. Compile Tailwind v3 + PostCSS -> dist/assets/app.css
  const cssInputPath = path.join(rootDir, 'src', 'index.css');
  const cssSource = await fs.readFile(cssInputPath, 'utf8');
  const tailwindConfigPath = path.join(rootDir, 'tailwind.config.cjs');
  const cssResult = await postcss([
    tailwindcss(tailwindConfigPath),
    autoprefixer,
  ]).process(cssSource, {
    from: cssInputPath,
    to: path.join(assetsDir, 'app.css'),
  });
  await fs.writeFile(path.join(assetsDir, 'app.css'), cssResult.css, 'utf8');

  // 3. Bundle src/main.tsx -> dist/assets/app.js via esbuild-wasm
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'main.tsx')],
    bundle: true,
    minify: true,
    format: 'esm',
    target: ['es2020'],
    jsx: 'automatic',
    define: {
      'process.env.NODE_ENV': '"production"',
    },
    outfile: path.join(assetsDir, 'app.js'),
    plugins: [aliasAndCssPlugin],
  });

  // 4. Transform index.html -> dist/index.html with zero inline scripts
  let html = await fs.readFile(path.join(rootDir, 'index.html'), 'utf8');
  html = html.replace(
    /<script\s+type="module"\s+src="\/src\/main\.tsx"\s*><\/script>/i,
    '<script type="module" src="./assets/app.js"></script>'
  );
  if (!html.includes('./assets/app.css')) {
    html = html.replace(
      '</head>',
      '  <link rel="stylesheet" href="./assets/app.css" />\n</head>'
    );
  }
  await fs.writeFile(path.join(distDir, 'index.html'), html, 'utf8');

  const cssStat = await fs.stat(path.join(assetsDir, 'app.css'));
  const jsStat = await fs.stat(path.join(assetsDir, 'app.js'));
  console.log(`Built dist/assets/app.css (${cssStat.size} B), dist/assets/app.js (${jsStat.size} B)`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
