import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Anti-bot detection: Rotating user agents
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36 Edg/119.0.0.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0',
  'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0',
];

const ACCEPT_LANGUAGES = [
  'en-US,en;q=0.9',
  'en-GB,en;q=0.9,en-US;q=0.8',
  'en-US,en;q=0.9,es;q=0.8',
  'en,en-US;q=0.9,en-GB;q=0.8',
];

function getRandomElement<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateFingerprint() {
  return {
    userAgent: getRandomElement(USER_AGENTS),
    acceptLanguage: getRandomElement(ACCEPT_LANGUAGES),
    secChUa: '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
    secChUaPlatform: getRandomElement(['"Windows"', '"macOS"', '"Linux"']),
    secChUaMobile: '?0',
  };
}

async function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

interface SearchResult {
  title: string;
  url: string;
  description: string;
  favicon?: string;
  displayUrl?: string;
  age?: string;
  extra_snippets?: string[];
}

interface ImageResult {
  title: string;
  url: string;
  thumbnail: string;
  source: string;
  width?: number;
  height?: number;
}

interface NewsResult {
  title: string;
  url: string;
  description: string;
  source: string;
  age: string;
  thumbnail?: string;
}

interface VideoResult {
  title: string;
  url: string;
  thumbnail: string;
  duration?: string;
  source: string;
  views?: string;
}

async function scrapeBraveSearch(
  query: string, 
  options: {
    count?: number;
    offset?: number;
    country?: string;
    searchLang?: string;
    safesearch?: 'off' | 'moderate' | 'strict';
    freshness?: string;
    textDecorations?: boolean;
    spellcheck?: boolean;
  } = {}
): Promise<{ results: SearchResult[]; totalResults: number; queryTime: number }> {
  const startTime = Date.now();
  const fingerprint = generateFingerprint();
  
  const {
    count = 20,
    offset = 0,
  } = options;

  const params = new URLSearchParams({
    q: query,
    source: 'web',
  });

  if (offset > 0) {
    params.set('offset', offset.toString());
  }

  const url = `https://search.brave.com/search?${params.toString()}`;
  
  console.log(`[Brave Scraper] Fetching: ${url}`);

  // Add random delay to appear more human-like
  await delay(Math.random() * 500 + 200);

  const response = await fetch(url, {
    headers: {
      'User-Agent': fingerprint.userAgent,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'Accept-Language': fingerprint.acceptLanguage,
      'Accept-Encoding': 'gzip, deflate, br',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
      'Sec-Ch-Ua': fingerprint.secChUa,
      'Sec-Ch-Ua-Mobile': fingerprint.secChUaMobile,
      'Sec-Ch-Ua-Platform': fingerprint.secChUaPlatform,
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'Sec-Fetch-User': '?1',
      'Upgrade-Insecure-Requests': '1',
      'Referer': 'https://search.brave.com/',
      'DNT': '1',
    },
  });

  if (!response.ok) {
    console.error(`[Brave Scraper] HTTP Error: ${response.status}`);
    throw new Error(`Brave search returned ${response.status}`);
  }

  const html = await response.text();
  console.log(`[Brave Scraper] Received ${html.length} bytes`);

  const results: SearchResult[] = [];

  // Method 1: Extract using data-type="web" pattern
  const webPattern = /<div[^>]*data-type="web"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>[\s\S]*?<div[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  
  let match: RegExpExecArray | null;
  while ((match = webPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    
    const url = match[1];
    const title = match[2].replace(/<[^>]+>/g, '').trim();
    
    if (url && title && !url.includes('brave.com')) {
      // Try to find description
      let description = '';
      const descMatch = html.substring(match.index).match(/<div[^>]*class="[^"]*snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      if (descMatch) {
        description = descMatch[1].replace(/<[^>]+>/g, '').trim();
      }
      
      results.push({
        title,
        url,
        description,
        displayUrl: new URL(url).hostname,
      });
    }
  }

  // Method 2: Extract card results
  const cardPattern = /<div[^>]*class="[^"]*card[^"]*"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>[\s\S]*?<div[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/div>[\s\S]*?<div[^>]*class="[^"]*description[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    
    const url = cardMatch[1];
    const title = cardMatch[2].replace(/<[^>]+>/g, '').trim();
    const description = cardMatch[3].replace(/<[^>]+>/g, '').trim();
    
    if (url && title && !url.includes('brave.com')) {
      // Avoid duplicates
      if (!results.some(r => r.url === url)) {
        results.push({
          title,
          url,
          description,
          displayUrl: new URL(url).hostname,
        });
      }
    }
  }

  // Method 3: Simple link extraction as fallback
  if (results.length < 5) {
    const linkPattern = /<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/gi;
    
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkPattern.exec(html)) !== null) {
      if (results.length >= count) break;
      
      const url = linkMatch[1];
      const title = linkMatch[2].replace(/<[^>]+>/g, '').trim();
      
      if (url && title && !url.includes('brave.com') && url.startsWith('http')) {
        // Avoid duplicates
        if (!results.some(r => r.url === url)) {
          results.push({
            title,
            url,
            description: '',
            displayUrl: new URL(url).hostname,
          });
        }
      }
    }
  }

  const queryTime = Date.now() - startTime;
  console.log(`[Brave Scraper] Parsed ${results.length} results in ${queryTime}ms`);

  return {
    results: results.slice(0, count),
    totalResults: results.length,
    queryTime,
  };
}

async function scrapeImages(query: string, count: number = 20): Promise<ImageResult[]> {
  const fingerprint = generateFingerprint();
  const url = `https://search.brave.com/images?q=${encodeURIComponent(query)}`;
  
  console.log(`[Image Scraper] Fetching: ${url}`);
  
  await delay(Math.random() * 500 + 200);

  const response = await fetch(url, {
    headers: {
      'User-Agent': fingerprint.userAgent,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': fingerprint.acceptLanguage,
      'Sec-Ch-Ua': fingerprint.secChUa,
      'Sec-Ch-Ua-Mobile': fingerprint.secChUaMobile,
      'Sec-Ch-Ua-Platform': fingerprint.secChUaPlatform,
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'DNT': '1',
    },
  });

  const html = await response.text();
  const results: ImageResult[] = [];

  // Parse image results - modern Brave format
  const imgPattern = /<img[^>]*class="[^"]*tile[^"]*"[^>]*src="([^"]+)"[^>]*data-src="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/gi;
  
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    results.push({
      thumbnail: imgMatch[1],
      url: imgMatch[2],
      title: imgMatch[3] || 'Image',
      source: 'brave.com',
    });
  }

  // Alternative pattern
  const altPattern = /<a[^>]*href="([^"]+)"[^>]*class="[^"]*img-anchor[^"]*"[^>]*>[\s\S]*?<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/gi;
  
  let altMatch: RegExpExecArray | null;
  while ((altMatch = altPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    const url = altMatch[1];
    if (!results.some(r => r.url === url)) {
      results.push({
        thumbnail: altMatch[2],
        url: url,
        title: altMatch[3] || 'Image',
        source: new URL(url).hostname,
      });
    }
  }

  console.log(`[Image Scraper] Found ${results.length} images`);
  return results.slice(0, count);
}

async function scrapeNews(query: string, count: number = 20): Promise<NewsResult[]> {
  const fingerprint = generateFingerprint();
  const url = `https://search.brave.com/news?q=${encodeURIComponent(query)}`;
  
  console.log(`[News Scraper] Fetching: ${url}`);
  
  await delay(Math.random() * 500 + 200);

  const response = await fetch(url, {
    headers: {
      'User-Agent': fingerprint.userAgent,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': fingerprint.acceptLanguage,
      'Sec-Ch-Ua': fingerprint.secChUa,
      'Sec-Fetch-Dest': 'document',
      'DNT': '1',
    },
  });

  const html = await response.text();
  const results: NewsResult[] = [];

  const newsPattern = /<article[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>[\s\S]*?<h[234][^>]*>([\s\S]*?)<\/h[234]>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/gi;
  
  let newsMatch: RegExpExecArray | null;
  while ((newsMatch = newsPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    
    // Try to find source and time
    const articleHtml = html.substring(newsMatch.index, newsMatch.index + 2000);
    const sourceMatch = articleHtml.match(/<span[^>]*class="[^"]*source[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const timeMatch = articleHtml.match(/<time[^>]*>([\s\S]*?)<\/time>/i);
    
    results.push({
      url: newsMatch[1],
      title: newsMatch[2].replace(/<[^>]+>/g, '').trim(),
      description: newsMatch[3].replace(/<[^>]+>/g, '').trim(),
      source: sourceMatch ? sourceMatch[1].replace(/<[^>]+>/g, '').trim() : 'Unknown',
      age: timeMatch ? timeMatch[1].replace(/<[^>]+>/g, '').trim() : 'Recently',
    });
  }

  console.log(`[News Scraper] Found ${results.length} articles`);
  return results.slice(0, count);
}

async function scrapeVideos(query: string, count: number = 20): Promise<VideoResult[]> {
  const fingerprint = generateFingerprint();
  const url = `https://search.brave.com/videos?q=${encodeURIComponent(query)}`;
  
  console.log(`[Video Scraper] Fetching: ${url}`);
  
  await delay(Math.random() * 500 + 200);

  const response = await fetch(url, {
    headers: {
      'User-Agent': fingerprint.userAgent,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': fingerprint.acceptLanguage,
      'Sec-Ch-Ua': fingerprint.secChUa,
      'Sec-Fetch-Dest': 'document',
      'DNT': '1',
    },
  });

  const html = await response.text();
  const results: VideoResult[] = [];

  const videoPattern = /<div[^>]*class="[^"]*video-result[^"]*"[^>]*>[\s\S]*?<img[^>]*src="([^"]+)"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  
  let videoMatch: RegExpExecArray | null;
  while ((videoMatch = videoPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    
    const videoHtml = html.substring(videoMatch.index, videoMatch.index + 1500);
    const durationMatch = videoHtml.match(/<span[^>]*class="[^"]*duration[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    
    results.push({
      thumbnail: videoMatch[1],
      url: videoMatch[2],
      title: videoMatch[3].replace(/<[^>]+>/g, '').trim(),
      duration: durationMatch ? durationMatch[1].replace(/<[^>]+>/g, '').trim() : undefined,
      source: new URL(videoMatch[2]).hostname,
    });
  }

  console.log(`[Video Scraper] Found ${results.length} videos`);
  return results.slice(0, count);
}

async function scrapeSuggestions(query: string): Promise<string[]> {
  const fingerprint = generateFingerprint();
  const url = `https://search.brave.com/api/suggest?q=${encodeURIComponent(query)}`;
  
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': fingerprint.userAgent,
        'Accept': 'application/json',
        'Referer': 'https://search.brave.com/',
      },
    });

    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data) && data.length > 1) {
        return data[1] || [];
      }
    }
  } catch (e) {
    console.error('[Suggestions] Error:', e);
  }
  
  return [];
}

// Generate API documentation HTML
function generateDocsHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BraveSearch API</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: system-ui, -apple-system, sans-serif;
      background: #1a1a2e;
      color: #e6e6e6;
      line-height: 1.6;
      padding: 2rem;
    }
    .container { max-width: 1200px; margin: 0 auto; }
    h1 { 
      font-size: 2.5rem; 
      color: #00d4ff;
      margin-bottom: 1rem;
    }
    h2 { 
      color: #ff6b9d; 
      margin: 2rem 0 1rem;
      padding-bottom: 0.5rem;
      border-bottom: 2px solid #00d4ff44;
    }
    h3 { color: #00ffaa; margin: 1.5rem 0 0.5rem; }
    .endpoint {
      background: #162447;
      border-radius: 10px;
      padding: 1.5rem;
      margin: 1rem 0;
      border-left: 4px solid #00d4ff;
    }
    .method { 
      display: inline-block;
      background: #00d4ff;
      color: #000;
      padding: 0.25rem 0.75rem;
      border-radius: 4px;
      font-weight: bold;
      margin-right: 0.5rem;
      font-family: monospace;
    }
    .path { 
      font-size: 1.1rem;
      color: #fff;
      font-family: monospace;
    }
    .description { color: #a0a0c0; margin: 1rem 0; }
    code {
      background: #0f3460;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      font-family: monospace;
      color: #ffd166;
    }
    pre {
      background: #0f3460;
      border-radius: 8px;
      padding: 1rem;
      overflow-x: auto;
      margin: 1rem 0;
      font-family: monospace;
      border: 1px solid #00d4ff33;
    }
    table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
    th, td { 
      text-align: left; 
      padding: 0.75rem;
      border-bottom: 1px solid #00d4ff33;
    }
    th { color: #00ffaa; background: #0f346022; }
    .required { color: #ff6b6b; }
    .optional { color: #888; }
    .type { color: #ffd166; }
    a { color: #00d4ff; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .badge {
      display: inline-block;
      background: #ff6b9d33;
      color: #ff6b9d;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      font-size: 0.75rem;
      margin-left: 0.5rem;
      font-family: monospace;
    }
    .status { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; }
    .live { background: #00ffaa; }
    .endpoints { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1rem; }
    .endpoint-card { background: #162447; padding: 1rem; border-radius: 8px; }
    .example-box { background: #0f3460; padding: 1rem; border-radius: 8px; margin: 1rem 0; }
  </style>
</head>
<body>
  <div class="container">
    <h1>🔍 BraveSearch API</h1>
    <p class="description">Real-time Brave Search scraping API. No API key required. Built with Deno.</p>
    
    <div style="background: #00d4ff22; padding: 1rem; border-radius: 8px; margin: 1rem 0;">
      <span class="status live"></span> <strong>Status: Live</strong>
      <p>Base URL: <code>https://bravedeno.deno.dev</code></p>
    </div>
    
    <h2>Quick Start</h2>
    <div class="example-box">
      <h3>Try it now:</h3>
      <pre>curl "https://bravedeno.deno.dev/search?q=deno+typescript"</pre>
    </div>
    
    <h2>Available Endpoints</h2>
    <div class="endpoints">
      <div class="endpoint-card">
        <h3>🔎 Web Search</h3>
        <p><code>GET /search?q=query</code></p>
        <p>Search the web with Brave</p>
      </div>
      <div class="endpoint-card">
        <h3>🖼️ Image Search</h3>
        <p><code>GET /images?q=query</code></p>
        <p>Search for images</p>
      </div>
      <div class="endpoint-card">
        <h3>📰 News Search</h3>
        <p><code>GET /news?q=query</code></p>
        <p>Search news articles</p>
      </div>
      <div class="endpoint-card">
        <h3>🎬 Video Search</h3>
        <p><code>GET /videos?q=query</code></p>
        <p>Search for videos</p>
      </div>
      <div class="endpoint-card">
        <h3>💡 Suggestions</h3>
        <p><code>GET /suggest?q=query</code></p>
        <p>Get autocomplete suggestions</p>
      </div>
      <div class="endpoint-card">
        <h3>📚 Documentation</h3>
        <p><code>GET /</code> or <code>GET /docs</code></p>
        <p>This documentation page</p>
      </div>
    </div>
    
    <h2>Detailed Documentation</h2>
    
    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/search</span>
      <span class="badge">Web Search</span>
      <p class="description">Search the web using Brave Search.</p>
      
      <h3>Parameters</h3>
      <table>
        <tr><th>Parameter</th><th>Type</th><th>Required</th><th>Description</th></tr>
        <tr><td>q</td><td><code class="type">string</code></td><td class="required">Yes</td><td>Search query</td></tr>
        <tr><td>count</td><td><code class="type">number</code></td><td class="optional">No</td><td>Results per page (default: 20, max: 100)</td></tr>
        <tr><td>offset</td><td><code class="type">number</code></td><td class="optional">No</td><td>Pagination offset (default: 0)</td></tr>
      </table>
      
      <h3>Example</h3>
      <pre>GET /search?q=artificial+intelligence&count=10&offset=0</pre>
      
      <h3>Response</h3>
      <pre>{
  "query": "artificial intelligence",
  "results": [
    {
      "title": "What is Artificial Intelligence?",
      "url": "https://example.com/ai",
      "description": "Learn about AI...",
      "displayUrl": "example.com"
    }
  ],
  "totalResults": 10,
  "queryTime": 350,
  "timestamp": "2024-01-20T12:00:00Z"
}</pre>
    </div>

    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/images</span>
      <span class="badge">Image Search</span>
      <p class="description">Search for images using Brave Image Search.</p>
      <pre>GET /images?q=cats&count=5</pre>
    </div>

    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/news</span>
      <span class="badge">News Search</span>
      <p class="description">Search for news articles using Brave News.</p>
      <pre>GET /news?q=technology&count=8</pre>
    </div>

    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/videos</span>
      <span class="badge">Video Search</span>
      <p class="description">Search for videos using Brave Video Search.</p>
      <pre>GET /videos?q=tutorials&count=6</pre>
    </div>

    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/suggest</span>
      <span class="badge">Autocomplete</span>
      <p class="description">Get search suggestions/autocomplete.</p>
      <pre>GET /suggest?q=artific</pre>
    </div>

    <h2>Rate Limiting</h2>
    <p>Please be respectful: Maximum 5 requests per second per IP address.</p>
    
    <h2>CORS Support</h2>
    <p>All endpoints support CORS for browser-based applications.</p>
    
    <h2>Error Handling</h2>
    <table>
      <tr><th>Code</th><th>Description</th></tr>
      <tr><td>400</td><td>Bad Request - Missing or invalid parameters</td></tr>
      <tr><td>429</td><td>Too Many Requests - Rate limit exceeded</td></tr>
      <tr><td>500</td><td>Server Error - Internal scraping error</td></tr>
      <tr><td>503</td><td>Service Unavailable - Brave is blocking requests</td></tr>
    </table>
    
    <h2>Open Source</h2>
    <p>This API is open source. Contributions welcome!</p>
    
    <div style="margin-top: 3rem; padding-top: 1rem; border-top: 1px solid #00d4ff33; text-align: center; color: #888;">
      <p>BraveSearch API v1.0 • Powered by Deno Deploy</p>
      <p>This service is not affiliated with Brave Software Inc.</p>
    </div>
  </div>
</body>
</html>`;
}

// Simple in-memory rate limiting
const rateLimit = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const RATE_LIMIT_MAX = 30; // 30 requests per minute

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const userData = rateLimit.get(ip);
  
  if (!userData) {
    rateLimit.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return true;
  }
  
  if (now > userData.resetTime) {
    rateLimit.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return true;
  }
  
  if (userData.count >= RATE_LIMIT_MAX) {
    return false;
  }
  
  userData.count++;
  return true;
}

// Clean up old rate limit entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [ip, data] of rateLimit.entries()) {
    if (now > data.resetTime + 60000) { // 1 minute after reset
      rateLimit.delete(ip);
    }
  }
}, 60000); // Clean every minute

serve(async (req) => {
  const clientIP = req.headers.get('x-forwarded-for') || 'unknown';
  const url = new URL(req.url);
  const path = url.pathname;
  
  console.log(`[${new Date().toISOString()}] ${req.method} ${path} from ${clientIP}`);

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Health check endpoint
  if (path === '/health' || path === '/ping') {
    return new Response('OK', {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  // Check rate limit for API endpoints (exclude docs and health)
  if (!path.startsWith('/docs') && path !== '/' && path !== '/health' && path !== '/ping') {
    if (!checkRateLimit(clientIP)) {
      return new Response(
        JSON.stringify({
          error: 'Rate limit exceeded',
          message: 'Maximum 30 requests per minute. Please slow down.',
        }),
        {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }
  }

  try {
    // API Documentation
    if (path === '/' || path === '/docs') {
      return new Response(generateDocsHtml(), {
        headers: { ...corsHeaders, 'Content-Type': 'text/html' },
      });
    }

    // Web Search
    if (path === '/search') {
      const query = url.searchParams.get('q');
      if (!query) {
        return new Response(JSON.stringify({ error: 'Missing query parameter: q' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const count = Math.min(parseInt(url.searchParams.get('count') || '20'), 100);
      const offset = parseInt(url.searchParams.get('offset') || '0');

      const { results, totalResults, queryTime } = await scrapeBraveSearch(query, {
        count,
        offset,
      });

      return new Response(JSON.stringify({
        query,
        results,
        totalResults,
        queryTime,
        timestamp: new Date().toISOString(),
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Image Search
    if (path === '/images') {
      const query = url.searchParams.get('q');
      if (!query) {
        return new Response(JSON.stringify({ error: 'Missing query parameter: q' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const count = Math.min(parseInt(url.searchParams.get('count') || '20'), 100);
      const results = await scrapeImages(query, count);

      return new Response(JSON.stringify({
        query,
        results,
        totalResults: results.length,
        timestamp: new Date().toISOString(),
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // News Search
    if (path === '/news') {
      const query = url.searchParams.get('q');
      if (!query) {
        return new Response(JSON.stringify({ error: 'Missing query parameter: q' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const count = Math.min(parseInt(url.searchParams.get('count') || '20'), 100);
      const results = await scrapeNews(query, count);

      return new Response(JSON.stringify({
        query,
        results,
        totalResults: results.length,
        timestamp: new Date().toISOString(),
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Video Search
    if (path === '/videos') {
      const query = url.searchParams.get('q');
      if (!query) {
        return new Response(JSON.stringify({ error: 'Missing query parameter: q' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const count = Math.min(parseInt(url.searchParams.get('count') || '20'), 100);
      const results = await scrapeVideos(query, count);

      return new Response(JSON.stringify({
        query,
        results,
        totalResults: results.length,
        timestamp: new Date().toISOString(),
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Autocomplete Suggestions
    if (path === '/suggest') {
      const query = url.searchParams.get('q');
      if (!query) {
        return new Response(JSON.stringify({ error: 'Missing query parameter: q' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const suggestions = await scrapeSuggestions(query);

      return new Response(JSON.stringify({
        query,
        suggestions,
        timestamp: new Date().toISOString(),
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Batch Search
    if (path === '/batch' && req.method === 'POST') {
      try {
        const body = await req.json();
        const { queries, type = 'web', count = 20 } = body;

        if (!queries || !Array.isArray(queries) || queries.length === 0) {
          return new Response(JSON.stringify({ error: 'Missing or invalid queries array' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        if (queries.length > 5) {
          return new Response(JSON.stringify({ 
            error: 'Too many queries',
            message: 'Maximum 5 queries per batch request' 
          }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        const results = await Promise.all(
          queries.slice(0, 5).map(async (query: string) => {
            try {
              if (type === 'images') {
                const images = await scrapeImages(query, count);
                return { query, results: images, success: true };
              } else if (type === 'news') {
                const news = await scrapeNews(query, count);
                return { query, results: news, success: true };
              } else if (type === 'videos') {
                const videos = await scrapeVideos(query, count);
                return { query, results: videos, success: true };
              } else {
                const data = await scrapeBraveSearch(query, { count });
                return { query, ...data, success: true };
              }
            } catch (err: any) {
              return { 
                query, 
                error: err.message || 'Unknown error', 
                success: false 
              };
            }
          })
        );

        return new Response(JSON.stringify({
          batchResults: results,
          totalQueries: queries.length,
          processedQueries: Math.min(queries.length, 5),
          timestamp: new Date().toISOString(),
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } catch (err: any) {
        return new Response(JSON.stringify({ 
          error: 'Invalid JSON body',
          message: err.message 
        }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // 404 for unknown endpoints
    return new Response(JSON.stringify({ 
      error: 'Not Found',
      message: 'Endpoint not found',
      availableEndpoints: [
        '/docs',
        '/search',
        '/images', 
        '/news',
        '/videos',
        '/suggest',
        '/batch',
        '/health'
      ],
    }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err: any) {
    console.error(`[API Error] ${err.message}`);
    return new Response(JSON.stringify({ 
      error: 'Internal Server Error',
      message: err.message,
      timestamp: new Date().toISOString(),
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
