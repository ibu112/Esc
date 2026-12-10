#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const indexPath = path.join(rootDir, 'index.html');
const distCssPath = path.join(rootDir, 'dist', 'tailwind.css');
const inputCssPath = path.join(rootDir, 'src', 'input.css');

const errors = [];

const html = fs.readFileSync(indexPath, 'utf8');

if (/cdn\.tailwindcss\.com/i.test(html)) {
  errors.push('index.html must not reference cdn.tailwindcss.com.');
}

if (/\btailwind\.config\s*=/i.test(html)) {
  errors.push('index.html must not contain an inline tailwind.config script.');
}

const cssLinkMatch = html.match(/<link\b[^>]*href=["']\.\/dist\/tailwind\.css["'][^>]*>/i);
const styleTagIndex = html.search(/<style\b/i);
if (!cssLinkMatch) {
  errors.push('index.html must link ./dist/tailwind.css in <head>.');
} else if (styleTagIndex !== -1 && cssLinkMatch.index > styleTagIndex) {
  errors.push('index.html must link ./dist/tailwind.css before the custom <style> block.');
}

if (!fs.existsSync(distCssPath)) {
  errors.push('dist/tailwind.css is missing. Run "npm run build:css" to generate it.');
} else {
  const existingCss = fs.readFileSync(distCssPath, 'utf8');
  if (!existingCss.trim()) {
    errors.push('dist/tailwind.css is empty. Run "npm run build:css" to regenerate it.');
  } else {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-tailwind-check-'));
    const tmpCssPath = path.join(tmpDir, 'tailwind.css');
    try {
      const binName = process.platform === 'win32' ? 'tailwindcss.cmd' : 'tailwindcss';
      const tailwindBin = path.join(rootDir, 'node_modules', '.bin', binName);
      if (!fs.existsSync(tailwindBin)) {
        errors.push('Local tailwindcss binary not found. Run "npm install" first.');
      } else {
        execFileSync(
          tailwindBin,
          ['-i', inputCssPath, '-o', tmpCssPath, '--minify'],
          { cwd: rootDir, stdio: 'pipe' }
        );
        const freshCss = fs.readFileSync(tmpCssPath, 'utf8');
        if (existingCss !== freshCss) {
          errors.push(
            'dist/tailwind.css is stale and differs from a fresh Tailwind CLI build. Run "npm run build:css" and commit the updated file.'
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

console.log('CSS verification passed: no Play CDN references and dist/tailwind.css is up to date.');
