import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { chromium } from 'playwright';
import { config } from '../config.js';

async function assertPublicHttps(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Only public HTTPS URLs without embedded credentials are allowed.');
  const hostname = url.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname === 'metadata.google.internal') throw new Error('Local and cloud-metadata hosts are blocked.');
  const addresses = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) throw new Error('URL resolves to a private or reserved network address.');
  return url;
}

function isPublicAddress(address) {
  if (address.includes(':')) return !(/^::1$|^fc|^fd|^fe80|^::$|^::ffff:(10\.|127\.|192\.168\.)/i.test(address));
  const [a, b] = address.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168));
}

export const skillCatalog = [
  { id: 'websearch', name: 'Web search', description: 'Search the public web with Tavily.', enabled: Boolean(config.tavilyApiKey) },
  { id: 'research', name: 'Research URL', description: 'Fetch and extract readable text from a public HTTPS page.', enabled: true },
  { id: 'automation', name: 'Browser automation', description: 'Navigate, click, type, fill, submit with approval, and take screenshots using Playwright.', enabled: true },
  { id: 'summarize', name: 'Summarize text', description: 'Create a concise extractive summary of supplied text.', enabled: true },
];

export function summarizeSkillText(text) {
  const sentences = String(text).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]?/g) || [];
  if (!sentences.length) return 'No text was provided.';
  const ranked = sentences.map((sentence, index) => ({ sentence: sentence.trim(), index, score: sentence.trim().split(/\s+/).length })).filter(row => row.sentence.length > 25).sort((a, b) => b.score - a.score).slice(0, 5).sort((a, b) => a.index - b.index);
  return ranked.map(row => row.sentence).join(' ');
}

export async function runSkill(skillId, input) {
  if (skillId === 'summarize') return { text: summarizeSkillText(input.text || '') };
  if (skillId === 'websearch') {
    if (!config.tavilyApiKey) throw Object.assign(new Error('TAVILY_API_KEY is not configured.'), { status: 503 });
    const response = await fetch('https://api.tavily.com/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ api_key: config.tavilyApiKey, query: input.query, max_results: 5, include_answer: true }), signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw Object.assign(new Error(`Tavily returned HTTP ${response.status}`), { status: 502 });
    const data = await response.json();
    return { answer: data.answer || null, results: (data.results || []).map(row => ({ title: row.title, url: row.url, content: row.content, score: row.score })) };
  }
  if (skillId === 'research') {
    const url = await assertPublicHttps(input.url);
    const response = await fetch(url, { headers: { 'user-agent': 'FairplayResearch/1.0', accept: 'text/html,text/plain' }, signal: AbortSignal.timeout(12_000), redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) throw new Error('Redirects are not followed by the research tool. Re-enter the final public HTTPS URL.');
    if (!response.ok) throw new Error(`Research URL returned HTTP ${response.status}`);
    const type = response.headers.get('content-type') || '';
    if (!type.includes('text/html') && !type.includes('text/plain')) throw new Error('Research supports HTML and plain-text pages only.');
    const body = (await response.text()).slice(0, 1_000_000);
    const text = type.includes('html') ? body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim() : body;
    return { url: url.toString(), text: text.slice(0, 12_000), summary: summarizeSkillText(text.slice(0, 12_000)) };
  }
  if (skillId === 'automation') return runAutomation(input);
  throw Object.assign(new Error('Unknown skill.'), { status: 404 });
}

async function runAutomation(input) {
  const url = await assertPublicHttps(input.url);
  const steps = input.steps || [{ action: 'goto' }];
  if (steps.length > 12) throw new Error('A browser run is limited to 12 actions.');
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ acceptDownloads: false, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.protocol !== 'https:') return route.abort();
      return route.continue();
    });
    const actions = [];
    for (const step of steps) {
      const selector = String(step.selector || '').slice(0, 300);
      if (step.action === 'goto') await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 15_000 });
      else if (step.action === 'click') await page.locator(selector).click();
      else if (step.action === 'type') await page.locator(selector).pressSequentially(String(step.text || '').slice(0, 2000));
      else if (step.action === 'fill') {
        if (/password|ssn|social.?security|credit.?card|cvv|bank.?account/i.test(selector) && step.approved !== true) throw new Error('Sensitive field detected. Approve this form action in the browser before retrying.');
        await page.locator(selector).fill(String(step.text || '').slice(0, 2000));
      } else if (step.action === 'submit') {
        if (step.approved !== true) throw new Error('Form submission requires explicit user approval.');
        await page.locator(selector).click();
      } else if (step.action !== 'screenshot') throw new Error(`Unsupported browser action: ${step.action}`);
      actions.push({ action: step.action, url: page.url() });
    }
    const screenshot = await page.screenshot({ type: 'png', fullPage: false, animations: 'disabled' });
    const title = await page.title().catch(() => '');
    const text = await page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
    return { title, url: page.url(), actions, text: text.slice(0, 4000), screenshot: screenshot.toString('base64') };
  } catch (error) {
    if (/Executable doesn't exist|browserType\.launch/i.test(error.message)) throw Object.assign(new Error('Playwright browser is not installed. Run npx playwright install chromium.'), { status: 503 });
    throw error;
  } finally { await browser?.close(); }
}
