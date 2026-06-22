// SAP Scraper v2 — supports learning.sap.com and help.sap.com

var scraperState = null;

chrome.runtime.onMessage.addListener(function(msg, sender, sendResponse) {
  if (msg.type === 'START') {
    if (scraperState && scraperState.running) {
      sendResponse({ ok: false, error: 'Already running' });
      return false;
    }
    startScraping(msg.tabId, msg.tabUrl);
    sendResponse({ ok: true });
    return false;
  }
  if (msg.type === 'STATUS') {
    sendResponse(scraperState);
    return false;
  }
  if (msg.type === 'STOP') {
    if (scraperState) scraperState.stopped = true;
    sendResponse({ ok: true });
    return false;
  }
});

// ─── Site detection ───────────────────────────────────────────────────────────

function detectSite(url) {
  if (url && url.includes('learning.sap.com')) return 'learning';
  if (url && url.includes('help.sap.com'))     return 'help';
  return null;
}

// Per-site configuration: container selectors and elements to strip before extraction
var SITE_CONFIG = {
  learning: {
    containerSelectors: [
      '[class*="LessonContent_lessonContainer"]',
      '[class*="CourseContentLayout_content"]'
    ],
    removeSelectors: [
      '[class*="Navigation"]', '[class*="navigation"]',
      '[class*="Breadcrumb"]', '[class*="breadcrumb"]',
      'nav', 'aside',
      'input[type="checkbox"]',
      '[class*="Feedback"]',  '[class*="feedback"]',
      '[class*="NextLesson"]', '[class*="nextLesson"]'
    ]
  },
  help: {
    containerSelectors: [
      // Middle content div — the one child of .w-sidebars that is NOT a sidebar
      '.w-sidebars > div:not(.sidebar-wrapper)'
    ],
    removeSelectors: [
      '.sidebar-wrapper',
      'nav', 'aside',
      '[class*="feedback"]', '[class*="Feedback"]',
      // Interactive image maps produce noisy text
      '[class*="imagemap-wrapper"]',
      '[class*="tooltip"]'
    ]
  }
};

// ─── Main orchestration ───────────────────────────────────────────────────────

async function startScraping(tabId, tabUrl) {
  var siteType = detectSite(tabUrl);

  scraperState = {
    running: true,
    stopped: false,
    done: false,
    error: null,
    current: 0,
    total: 0,
    currentTitle: '',
    siteType: siteType
  };

  if (!siteType) {
    scraperState.running = false;
    scraperState.error = 'Unsupported site. Navigate to learning.sap.com or help.sap.com first.';
    return;
  }

  try {
    var links = await getLinks(tabId, siteType);
    if (!links || links.length === 0) {
      throw new Error('No page links found in the navigation. Make sure you are on a course or documentation page.');
    }

    scraperState.total = links.length;
    var sections = [];

    for (var i = 0; i < links.length; i++) {
      if (scraperState.stopped) break;

      scraperState.current = i + 1;
      scraperState.currentTitle = links[i].title;

      await navigateTo(tabId, links[i].url);
      var md = await extractMarkdown(tabId, links[i].title, siteType);
      if (md) sections.push(md);
    }

    var docName = extractDocName(links[0].url, siteType);
    var fullContent = '# ' + docName + '\n\n_Exported by SAP Scraper_\n\n---\n\n'
      + sections.join('\n\n---\n\n');

    await downloadMarkdown(fullContent, docName + '.md');

    scraperState.running = false;
    scraperState.done = true;

  } catch (e) {
    scraperState.running = false;
    scraperState.error = e.message || String(e);
  }
}

// ─── Link collection ─────────────────────────────────────────────────────────

async function getLinks(tabId, siteType) {
  var results = await chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: function(site) {
      var seen = new Set();
      var links = [];
      var pathname = window.location.pathname;
      var parts = pathname.split('/').filter(Boolean);

      var base;
      if (site === 'learning') {
        // /courses/<slug>/lesson  →  base = /courses/<slug>/
        base = '/' + parts[0] + '/' + parts[1] + '/';
      } else {
        // /docs/<product>/<guide>/page  →  base = /docs/<product>/<guide>/
        base = '/' + parts[0] + '/' + parts[1] + '/' + parts[2] + '/';
      }

      document.querySelectorAll('a').forEach(function(a) {
        var full = a.href;
        // Must contain our base path and belong to the same host
        if (full.indexOf(base) === -1) return;
        if (full.indexOf(window.location.host) === -1) return;
        // Skip pure anchor links
        if (full.indexOf('#') !== -1) return;
        if (seen.has(full)) return;
        seen.add(full);

        // Derive a readable title from the closest list item
        var li = a.closest('li');
        var raw = li ? li.textContent : a.textContent;
        var title = raw.split('\n')
          .map(function(s) { return s.trim(); })
          .filter(function(s) { return s.length > 0; })[0] || full;

        links.push({ url: full, title: title });
      });

      return links;
    },
    args: [siteType]
  });

  return results[0].result;
}

// ─── Navigation ───────────────────────────────────────────────────────────────

function navigateTo(tabId, url) {
  return new Promise(function(resolve) {
    chrome.tabs.update(tabId, { url: url });

    function onUpdated(id, info) {
      if (id === tabId && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        // Allow the JS framework time to render content
        setTimeout(resolve, 2000);
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

// ─── Content extraction ───────────────────────────────────────────────────────

async function extractMarkdown(tabId, pageTitle, siteType) {
  var cfg = SITE_CONFIG[siteType];

  var results = await chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: function(title, containerSelectors, removeSelectors) {

      // ── HTML → Markdown converter ──────────────────────────────────────────
      function toMd(node) {
        if (node.nodeType === 3) {
          return node.textContent.replace(/\s+/g, ' ');
        }
        if (node.nodeType !== 1) return '';

        var tag = node.tagName.toLowerCase();
        var cls = (node.className && node.className.toString) ? node.className.toString() : '';

        // Always skip these tags
        if (tag === 'script' || tag === 'style' || tag === 'button' ||
            tag === 'input'  || tag === 'select') return '';

        // Video players
        if (cls.indexOf('KalturaPlayer') !== -1 ||
            cls.indexOf('kaltura-player') !== -1 ||
            cls.indexOf('playkit') !== -1 ||
            tag === 'video') {
          return '\n\n> **[Video — content not extractable]**\n\n';
        }

        // Interactive demos (learning site)
        if (cls.indexOf('Demo') !== -1 && cls.indexOf('demo') !== -1) {
          return '\n\n> **[Interactive Demo — content not extractable]**\n\n';
        }

        // Lists: handled before computing inner to avoid double processing
        if (tag === 'ul') {
          var ulItems = Array.from(node.children).map(function(li) {
            return '- ' + toMd(li).trim();
          });
          return '\n' + ulItems.join('\n') + '\n';
        }
        if (tag === 'ol') {
          var olItems = Array.from(node.children).map(function(li, i) {
            return (i + 1) + '. ' + toMd(li).trim();
          });
          return '\n' + olItems.join('\n') + '\n';
        }

        // Tables: render as plain text rows separated by pipes
        if (tag === 'table') {
          var rows = Array.from(node.querySelectorAll('tr')).map(function(tr) {
            var cells = Array.from(tr.querySelectorAll('th, td')).map(function(td) {
              return toMd(td).trim();
            });
            return '| ' + cells.join(' | ') + ' |';
          });
          if (rows.length === 0) return '';
          // Insert a separator after the first row (header)
          var sep = rows[0].replace(/[^|]/g, '-').replace(/--+/g, '--');
          rows.splice(1, 0, sep);
          return '\n' + rows.join('\n') + '\n';
        }

        // Recurse into children for everything else
        var inner = Array.from(node.childNodes).map(toMd).join('');
        var trimmed = inner.trim();
        if (!trimmed) return '';

        if (tag === 'h1') return '\n# '    + trimmed + '\n';
        if (tag === 'h2') return '\n## '   + trimmed + '\n';
        if (tag === 'h3') return '\n### '  + trimmed + '\n';
        if (tag === 'h4') return '\n#### ' + trimmed + '\n';
        if (tag === 'p')  return '\n' + trimmed + '\n';
        if (tag === 'strong' || tag === 'b') return '**' + trimmed + '**';
        if (tag === 'em'     || tag === 'i') return '*'  + trimmed + '*';
        if (tag === 'code')  return '`' + trimmed + '`';
        if (tag === 'pre')   return '\n```\n' + trimmed + '\n```\n';
        if (tag === 'br')    return '\n';
        if (tag === 'hr')    return '\n---\n';
        if (tag === 'a')     return trimmed ? '[' + trimmed + '](' + node.href + ')' : '';
        if (tag === 'img')   return '![' + (node.alt || 'image') + '](' + node.src + ')';

        // SAP Learning note boxes
        if (cls === 'noteBody') return '\n> **Note:** ' + trimmed + '\n';

        // SAP Help Portal note/caution/tip callouts
        if (cls.indexOf('note') !== -1 && cls.indexOf('tooltip') === -1) {
          return '\n> **Note:** ' + trimmed + '\n';
        }
        if (cls.indexOf('caution') !== -1) return '\n> **Caution:** ' + trimmed + '\n';
        if (cls.indexOf('tip')     !== -1) return '\n> **Tip:** '     + trimmed + '\n';
        if (cls.indexOf('warning') !== -1) return '\n> **Warning:** ' + trimmed + '\n';

        // Default: return children's text
        return inner;
      }

      // ── Find the content container ─────────────────────────────────────────
      var container = null;
      for (var i = 0; i < containerSelectors.length; i++) {
        try { container = document.querySelector(containerSelectors[i]); }
        catch(e) { continue; }
        if (container) break;
      }

      if (!container) return '# ' + title + '\n\n_[Content container not found on this page]_\n';

      var clone = container.cloneNode(true);

      // Strip navigation, sidebars, and noise elements
      removeSelectors.forEach(function(sel) {
        try {
          clone.querySelectorAll(sel).forEach(function(el) { el.remove(); });
        } catch(e) {}
      });

      var markdown = toMd(clone).replace(/\n{3,}/g, '\n\n').trim();
      return markdown;
    },
    args: [pageTitle, cfg.containerSelectors, cfg.removeSelectors]
  });

  return results[0].result;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function extractDocName(url, siteType) {
  var m;
  if (siteType === 'learning') {
    m = url.match(/\/courses\/([^/?#]+)/);
  } else {
    // /docs/<product>/<guide>/  — use the guide segment
    m = url.match(/\/docs\/[^/?#]+\/([^/?#]+)/);
  }
  if (!m) return 'sap-docs';
  return m[1].replace(/-/g, ' ').replace(/\b\w/g, function(c) { return c.toUpperCase(); });
}

function downloadMarkdown(content, filename) {
  return new Promise(function(resolve, reject) {
    var dataUrl = 'data:text/markdown;charset=utf-8,' + encodeURIComponent(content);
    chrome.downloads.download({ url: dataUrl, filename: filename, saveAs: true },
      function(downloadId) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(downloadId);
        }
      }
    );
  });
}
