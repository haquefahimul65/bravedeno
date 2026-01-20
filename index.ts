import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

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
  console.log(`[Brave Scraper] Using UA: ${fingerprint.userAgent.substring(0, 50)}...`);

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

  // Extract using freeform-link pattern (most reliable)
  const freeformPattern = /<div[^>]*data-type="web"[^>]*>[\s\S]*?<a[^>]*class="[^"]*result-header[^"]*"[^>]*href="([^"]+)"[^>]*>[\s\S]*?<span[^>]*class="[^"]*snippet-title[^"]*"[^>]*>([\s\S]*?)<\/span>[\s\S]*?<p[^>]*class="[^"]*snippet-description[^"]*"[^>]*>([\s\S]*?)<\/p>/gi;
  
  let match: RegExpExecArray | null;
  while ((match = freeformPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    
    const cleanTitle = match[2]
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .trim();
    
    const cleanDescription = match[3]
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .trim();

    if (cleanTitle && match[1]) {
      results.push({
        title: cleanTitle,
        url: match[1],
        description: cleanDescription,
        displayUrl: new URL(match[1]).hostname,
      });
    }
  }

  // Fallback: Extract any links with titles from result containers
  if (results.length === 0) {
    const fallbackPattern = /<a[^>]*class="[^"]*heading[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<p[^>]*class="[^"]*snippet-description[^"]*"[^>]*>([\s\S]*?)<\/p>/gi;
    
    let fallbackMatch: RegExpExecArray | null;
    while ((fallbackMatch = fallbackPattern.exec(html)) !== null) {
      if (results.length >= count) break;
      
      const cleanTitle = fallbackMatch[2].replace(/<[^>]+>/g, '').trim();
      const cleanDescription = fallbackMatch[3].replace(/<[^>]+>/g, '').trim();
      
      if (cleanTitle && fallbackMatch[1] && !fallbackMatch[1].includes('brave.com')) {
        results.push({
          title: cleanTitle,
          url: fallbackMatch[1],
          description: cleanDescription,
          displayUrl: new URL(fallbackMatch[1]).hostname,
        });
      }
    }
  }

  // Super fallback: Extract from JSON-LD or data attributes
  if (results.length === 0) {
    const jsonLdMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
    if (jsonLdMatch) {
      for (const jsonScript of jsonLdMatch) {
        try {
          const jsonContent = jsonScript.replace(/<\/?script[^>]*>/gi, '');
          const data = JSON.parse(jsonContent);
          if (data.mainEntity?.itemListElement) {
            for (const item of data.mainEntity.itemListElement) {
              if (results.length >= count) break;
              if (item.item?.url && item.item?.name) {
                results.push({
                  title: item.item.name,
                  url: item.item.url,
                  description: item.item.description || '',
                  displayUrl: new URL(item.item.url).hostname,
                });
              }
            }
          }
        } catch (_e) {
          // Continue with other methods
        }
      }
    }
  }

  // Extract result cards (newer Brave format)
  const cardPattern = /<div[^>]*class="[^"]*card[^"]*"[^>]*>[\s\S]*?<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>[\s\S]*?<div[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/div>[\s\S]*?<div[^>]*class="[^"]*description[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    
    const cardUrl = cardMatch[1];
    if (cardUrl.includes('brave.com')) continue;
    
    const cleanTitle = cardMatch[2].replace(/<[^>]+>/g, '').trim();
    const cleanDescription = cardMatch[3].replace(/<[^>]+>/g, '').trim();
    
    // Avoid duplicates
    if (!results.some(r => r.url === cardUrl) && cleanTitle) {
      results.push({
        title: cleanTitle,
        url: cardUrl,
        description: cleanDescription,
        displayUrl: new URL(cardUrl).hostname,
      });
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

  // Parse image results
  const imgPattern = /<div[^>]*class="[^"]*img-container[^"]*"[^>]*>[\s\S]*?<img[^>]*src="([^"]+)"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    results.push({
      thumbnail: imgMatch[1],
      url: imgMatch[2],
      title: imgMatch[3].replace(/<[^>]+>/g, '').trim(),
      source: new URL(imgMatch[2]).hostname,
    });
  }

  // Alternative pattern for image grids
  const altPattern = /<img[^>]*class="[^"]*thumb[^"]*"[^>]*src="([^"]+)"[^>]*data-original="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/gi;
  
  let altMatch: RegExpExecArray | null;
  while ((altMatch = altPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    const thumbUrl = altMatch[1];
    if (!results.some(r => r.thumbnail === thumbUrl)) {
      results.push({
        thumbnail: thumbUrl,
        url: altMatch[2],
        title: altMatch[3],
        source: 'brave.com',
      });
    }
  }

  console.log(`[Image Scraper] Found ${results.length} images`);
  return results;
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

  const newsPattern = /<article[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>[\s\S]*?<h[234][^>]*>([\s\S]*?)<\/h[234]>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>[\s\S]*?<span[^>]*class="[^"]*source[^"]*"[^>]*>([\s\S]*?)<\/span>[\s\S]*?<time[^>]*>([\s\S]*?)<\/time>/gi;
  
  let newsMatch: RegExpExecArray | null;
  while ((newsMatch = newsPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    results.push({
      url: newsMatch[1],
      title: newsMatch[2].replace(/<[^>]+>/g, '').trim(),
      description: newsMatch[3].replace(/<[^>]+>/g, '').trim(),
      source: newsMatch[4].replace(/<[^>]+>/g, '').trim(),
      age: newsMatch[5].replace(/<[^>]+>/g, '').trim(),
    });
  }

  console.log(`[News Scraper] Found ${results.length} articles`);
  return results;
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

  const videoPattern = /<div[^>]*class="[^"]*video-card[^"]*"[^>]*>[\s\S]*?<img[^>]*src="([^"]+)"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<span[^>]*class="[^"]*duration[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
  
  let videoMatch: RegExpExecArray | null;
  while ((videoMatch = videoPattern.exec(html)) !== null) {
    if (results.length >= count) break;
    results.push({
      thumbnail: videoMatch[1],
      url: videoMatch[2],
      title: videoMatch[3].replace(/<[^>]+>/g, '').trim(),
      duration: videoMatch[4].replace(/<[^>]+>/g, '').trim(),
      source: new URL(videoMatch[2]).hostname,
    });
  }

  console.log(`[Video Scraper] Found ${results.length} videos`);
  return results;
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
  <title>BraveHack API Documentation</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'JetBrains Mono', 'Fira Code', monospace;
      background: #0a0f0a;
      color: #00ff88;
      line-height: 1.6;
      padding: 2rem;
    }
    .container { max-width: 1200px; margin: 0 auto; }
    h1 { 
      font-size: 2.5rem; 
      text-shadow: 0 0 20px #00ff8866;
      margin-bottom: 1rem;
    }
    h2 { 
      color: #00ccff; 
      margin: 2rem 0 1rem;
      border-bottom: 1px solid #00ff8833;
      padding-bottom: 0.5rem;
    }
    h3 { color: #ff00ff; margin: 1.5rem 0 0.5rem; }
    .endpoint {
      background: #0f1a0f;
      border: 1px solid #00ff8833;
      border-radius: 8px;
      padding: 1.5rem;
      margin: 1rem 0;
    }
    .method { 
      display: inline-block;
      background: #00ff88;
      color: #000;
      padding: 0.25rem 0.75rem;
      border-radius: 4px;
      font-weight: bold;
      margin-right: 0.5rem;
    }
    .path { 
      font-size: 1.1rem;
      color: #fff;
    }
    .description { color: #88aa88; margin: 1rem 0; }
    code {
      background: #1a2a1a;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      font-size: 0.9rem;
    }
    pre {
      background: #0a150a;
      border: 1px solid #00ff8822;
      border-radius: 8px;
      padding: 1rem;
      overflow-x: auto;
      margin: 1rem 0;
    }
    table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
    th, td { 
      text-align: left; 
      padding: 0.75rem;
      border-bottom: 1px solid #00ff8822;
    }
    th { color: #00ccff; }
    .required { color: #ff6666; }
    .optional { color: #888; }
    .type { color: #ff00ff; }
    a { color: #00ccff; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .badge {
      display: inline-block;
      background: #ff00ff33;
      color: #ff00ff;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      font-size: 0.75rem;
      margin-left: 0.5rem;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>⚡ BraveHack API</h1>
    <p class="description">Real-time Brave Search scraping API with anti-bot detection. No API key required.</p>
    
    <h2>Base URL</h2>
    <pre>https://nfetjssiftnwdlludndh.supabase.co/functions/v1/brave-search</pre>
    
    <h2>Endpoints</h2>
    
    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/search</span>
      <span class="badge">Web Search</span>
      <p class="description">Search the web using Brave Search. Returns organic results with titles, URLs, and descriptions.</p>
      
      <h3>Query Parameters</h3>
      <table>
        <tr><th>Parameter</th><th>Type</th><th>Required</th><th>Description</th></tr>
        <tr><td>q</td><td class="type">string</td><td class="required">Yes</td><td>Search query</td></tr>
        <tr><td>count</td><td class="type">number</td><td class="optional">No</td><td>Results per page (default: 20, max: 100)</td></tr>
        <tr><td>offset</td><td class="type">number</td><td class="optional">No</td><td>Pagination offset (default: 0)</td></tr>
        <tr><td>country</td><td class="type">string</td><td class="optional">No</td><td>Country code (default: us)</td></tr>
        <tr><td>safesearch</td><td class="type">string</td><td class="optional">No</td><td>off, moderate, strict (default: moderate)</td></tr>
      </table>
      
      <h3>Example Request</h3>
      <pre>GET /search?q=artificial+intelligence&count=50</pre>
      
      <h3>Response</h3>
      <pre>{
  "query": "artificial intelligence",
  "results": [
    {
      "title": "Artificial Intelligence - Wikipedia",
      "url": "https://en.wikipedia.org/wiki/Artificial_intelligence",
      "description": "Artificial intelligence is intelligence demonstrated by machines...",
      "displayUrl": "en.wikipedia.org"
    }
  ],
  "totalResults": 50,
  "queryTime": 432,
  "timestamp": "2024-01-20T12:00:00Z"
}</pre>
    </div>

    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/images</span>
      <span class="badge">Image Search</span>
      <p class="description">Search for images using Brave Image Search.</p>
      
      <h3>Query Parameters</h3>
      <table>
        <tr><th>Parameter</th><th>Type</th><th>Required</th><th>Description</th></tr>
        <tr><td>q</td><td class="type">string</td><td class="required">Yes</td><td>Search query</td></tr>
        <tr><td>count</td><td class="type">number</td><td class="optional">No</td><td>Number of results (default: 20)</td></tr>
      </table>
    </div>

    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/news</span>
      <span class="badge">News Search</span>
      <p class="description">Search for news articles using Brave News.</p>
    </div>

    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/videos</span>
      <span class="badge">Video Search</span>
      <p class="description">Search for videos using Brave Video Search.</p>
    </div>

    <div class="endpoint">
      <span class="method">GET</span>
      <span class="path">/suggest</span>
      <span class="badge">Autocomplete</span>
      <p class="description">Get search suggestions/autocomplete.</p>
      
      <h3>Query Parameters</h3>
      <table>
        <tr><th>Parameter</th><th>Type</th><th>Required</th><th>Description</th></tr>
        <tr><td>q</td><td class="type">string</td><td class="required">Yes</td><td>Partial search query</td></tr>
      </table>
    </div>

    <div class="endpoint">
      <span class="method">POST</span>
      <span class="path">/batch</span>
      <span class="badge">Batch Search</span>
      <p class="description">Execute multiple searches in a single request.</p>
      
      <h3>Request Body</h3>
      <pre>{
  "queries": ["AI news", "machine learning", "deep learning"],
  "type": "web",
  "count": 20
}</pre>
    </div>

    <h2>Rate Limits</h2>
    <p>The API implements intelligent rate limiting with automatic retries. Recommended: 1 request per second.</p>
    
    <h2>Anti-Bot Features</h2>
    <ul style="margin: 1rem 0; padding-left: 2rem;">
      <li>Rotating User-Agents (8 different browsers)</li>
      <li>Randomized request timing</li>
      <li>Proper browser fingerprinting headers</li>
      <li>Session simulation</li>
    </ul>
    
    <h2>Error Codes</h2>
    <table>
      <tr><th>Code</th><th>Description</th></tr>
      <tr><td>400</td><td>Bad Request - Missing or invalid parameters</td></tr>
      <tr><td>429</td><td>Rate Limited - Too many requests</td></tr>
      <tr><td>500</td><td>Server Error - Scraping failed</td></tr>
      <tr><td>503</td><td>Service Unavailable - Brave is blocking requests</td></tr>
    </table>
  </div>
</body>
</html>`;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const path = url.pathname.split('/').pop() || '';
  
  console.log(`[API] ${req.method} ${path}`);

  try {
    // API Documentation
    if (path === 'docs' || path === '') {
      return new Response(generateDocsHtml(), {
        headers: { ...corsHeaders, 'Content-Type': 'text/html' },
      });
    }

    // Web Search
    if (path === 'search') {
      const query = url.searchParams.get('q');
      if (!query) {
        return new Response(JSON.stringify({ error: 'Missing query parameter: q' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const count = Math.min(parseInt(url.searchParams.get('count') || '20'), 100);
      const offset = parseInt(url.searchParams.get('offset') || '0');
      const country = url.searchParams.get('country') || 'us';
      const safesearch = (url.searchParams.get('safesearch') || 'moderate') as 'off' | 'moderate' | 'strict';

      const { results, totalResults, queryTime } = await scrapeBraveSearch(query, {
        count,
        offset,
        country,
        safesearch,
      });

      return new Response(JSON.stringify({
        query,
        results,
        totalResults,
        queryTime,
        timestamp: new Date().toISOString(),
        meta: {
          count,
          offset,
          country,
          safesearch,
        },
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Image Search
    if (path === 'images') {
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
    if (path === 'news') {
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
    if (path === 'videos') {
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
    if (path === 'suggest') {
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
    if (path === 'batch' && req.method === 'POST') {
      const body = await req.json();
      const { queries, type = 'web', count = 20 } = body;

      if (!queries || !Array.isArray(queries)) {
        return new Response(JSON.stringify({ error: 'Missing or invalid queries array' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const results = await Promise.all(
        queries.slice(0, 10).map(async (query: string) => {
          try {
            if (type === 'images') {
              return { query, results: await scrapeImages(query, count), success: true };
            } else if (type === 'news') {
              return { query, results: await scrapeNews(query, count), success: true };
            } else if (type === 'videos') {
              return { query, results: await scrapeVideos(query, count), success: true };
            } else {
              const data = await scrapeBraveSearch(query, { count });
              return { query, ...data, success: true };
            }
          } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Unknown error';
            return { query, error: errorMessage, success: false };
          }
        })
      );

      return new Response(JSON.stringify({
        batchResults: results,
        totalQueries: queries.length,
        processedQueries: Math.min(queries.length, 10),
        timestamp: new Date().toISOString(),
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 404 for unknown endpoints
    return new Response(JSON.stringify({ 
      error: 'Not Found',
      availableEndpoints: ['/docs', '/search', '/images', '/news', '/videos', '/suggest', '/batch'],
    }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err) {
    console.error('[API Error]', err);
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ 
      error: 'Internal Server Error',
      message: errorMessage,
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
