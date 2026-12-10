#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const indexPath = path.join(rootDir, 'index.html');
const outputCssPath = path.join(rootDir, 'styles', 'tailwind.css');
const inputCssPath = path.join(rootDir, 'styles', 'input.css');

const errors = [];

const html = fs.readFileSync(indexPath, 'utf8');

if (/cdn\.tailwindcss\.com/i.test(html)) {
  errors.push('index.html must not reference cdn.tailwindcss.com.');
}

if (/\btailwind\.config\s*=/i.test(html)) {
  errors.push('index.html must not contain an inline tailwind.config script.');
}

const tailwindLinkMatch = html.match(/<link\b[^>]*href=["'](?:\.\/)?styles\/tailwind\.css["'][^>]*>/i);
const customStylesLinkMatch = html.match(/<link\b[^>]*href=["'](?:\.\/)?styles\.css["'][^>]*>/i);
if (!tailwindLinkMatch) {
  errors.push('index.html must link ./styles/tailwind.css in <head>.');
}
if (!customStylesLinkMatch) {
  errors.push('index.html must link ./styles.css in <head>.');
}
if (tailwindLinkMatch && customStylesLinkMatch && tailwindLinkMatch.index < customStylesLinkMatch.index) {
  errors.push(
    'index.html must link ./styles/tailwind.css after ./styles.css so Tailwind utilities override .warm-border/.paper-card.'
  );
}

if (!fs.existsSync(outputCssPath)) {
  errors.push('styles/tailwind.css is missing. Run "npm run build:css" to generate it.');
} else {
  const existingCss = fs.readFileSync(outputCssPath, 'utf8');
  if (!existingCss.trim()) {
    errors.push('styles/tailwind.css is empty. Run "npm run build:css" to regenerate it.');
  } else {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-tailwind-check-'));
    const tmpCssPath = path.join(tmpDir, 'tailwind.css');
    try {
      const tailwindCliPath = path.join(rootDir, 'node_modules', 'tailwindcss', 'lib', 'cli.js');
      if (!fs.existsSync(tailwindCliPath)) {
        errors.push('Local tailwindcss CLI not found at node_modules/tailwindcss/lib/cli.js. Run "npm install" first.');
      } else {
        execFileSync(
          process.execPath,
          [tailwindCliPath, '-i', inputCssPath, '-o', tmpCssPath, '--minify'],
          { cwd: rootDir, stdio: 'pipe' }
        );
        const freshCss = fs.readFileSync(tmpCssPath, 'utf8');
        if (existingCss !== freshCss) {
          errors.push(
            'styles/tailwind.css is stale and differs from a fresh Tailwind CLI build. Run "npm run build:css" and commit the updated file.'
          );
        }
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}

if (errors.length > 0) {
  console.error('CSS verification failed:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('CSS verification passed: no Play CDN references, cascade order preserved, and styles/tailwind.css is up to date.');
