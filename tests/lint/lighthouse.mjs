// Lighthouse mobile scores for the main public pages, recorded (never gated) in reports/lighthouse.json.
// The tools are installed outside the app's own dependencies, like Playwright:
//   mkdir -p /tmp/lh && cd /tmp/lh && npm init -y && npm i lighthouse@13 chrome-launcher
//   LH_DIR=/tmp/lh CHROME_PATH=<chromium> BASE_URL=http://127.0.0.1:3109 node tests/lint/lighthouse.mjs
// The smoke run calls this after its checks when LIGHTHOUSE=1, so the server and database are already up.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const dir = process.env.LH_DIR ?? '/tmp/lh';
const base = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const req = createRequire(`${dir}/x.js`);
const lighthouse = (await import(pathToFileURL(req.resolve('lighthouse')).href)).default;
const chromeLauncher = await import(pathToFileURL(req.resolve('chrome-launcher')).href);
const pages = (process.env.PAGES ?? '/,/how-it-works,/fees,/faq,/guide,/legal/privacy').split(',');
const chrome = await chromeLauncher.launch({ chromePath: process.env.CHROME_PATH, chromeFlags: ['--headless=new', '--no-sandbox', '--no-proxy-server', '--disable-gpu'] });
const out = {};
try {
  for (const p of pages) {
    const r = await lighthouse(base + p, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] });
    const c = r.lhr.categories, a = r.lhr.audits;
    out[p] = {
      performance: Math.round(c.performance.score * 100), accessibility: Math.round(c.accessibility.score * 100),
      bestPractices: Math.round(c['best-practices'].score * 100), seo: Math.round(c.seo.score * 100),
      lcp: a['largest-contentful-paint'].displayValue, cls: a['cumulative-layout-shift'].displayValue, tbt: a['total-blocking-time'].displayValue
    };
    console.log(p, JSON.stringify(out[p]));
  }
} finally { await chrome.kill(); }
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync('reports/lighthouse.json', JSON.stringify(out, null, 2));
