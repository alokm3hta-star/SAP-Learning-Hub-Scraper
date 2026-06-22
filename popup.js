var btnStart = document.getElementById('btn-start');
var btnStop  = document.getElementById('btn-stop');
var statusLine = document.getElementById('status-line');
var progressInner = document.getElementById('progress-bar-inner');
var lessonTitle = document.getElementById('lesson-title');
var msg = document.getElementById('msg');

var pollInterval = null;

function setMsg(text, type) {
  msg.textContent = text;
  msg.className = type || '';
}

function updateUI(state) {
  if (!state) return;

  if (state.running) {
    btnStart.disabled = true;
    btnStop.style.display = 'inline-block';
    var pct = state.total > 0 ? Math.round((state.current / state.total) * 100) : 0;
    statusLine.textContent = 'Scraping... ' + state.current + ' / ' + state.total + ' (' + pct + '%)';
    progressInner.style.width = pct + '%';
    lessonTitle.textContent = state.currentTitle || '';
    setMsg('');
  } else if (state.done) {
    btnStart.disabled = false;
    btnStop.style.display = 'none';
    statusLine.textContent = 'Done! ' + state.total + ' lessons scraped.';
    progressInner.style.width = '100%';
    lessonTitle.textContent = '';
    setMsg('Markdown file downloaded to your Downloads folder.', 'success');
    clearInterval(pollInterval);
  } else if (state.error) {
    btnStart.disabled = false;
    btnStop.style.display = 'none';
    statusLine.textContent = 'Error during scraping.';
    setMsg(state.error, 'error');
    clearInterval(pollInterval);
  } else if (state.stopped) {
    btnStart.disabled = false;
    btnStop.style.display = 'none';
    statusLine.textContent = 'Stopped after ' + state.current + ' lessons.';
    setMsg('Partial file downloaded.', '');
    clearInterval(pollInterval);
  }
}

function pollStatus() {
  chrome.runtime.sendMessage({ type: 'STATUS' }, function(state) {
    if (chrome.runtime.lastError) return;
    updateUI(state);
  });
}

btnStart.addEventListener('click', function() {
  chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
    var tab = tabs[0];
    var supported = tab && tab.url && (tab.url.includes('learning.sap.com') || tab.url.includes('help.sap.com'));
    if (!supported) {
      setMsg('Please navigate to a page on learning.sap.com or help.sap.com first.', 'error');
      return;
    }
    btnStart.disabled = true;
    btnStop.style.display = 'inline-block';
    statusLine.textContent = 'Collecting page links...';
    setMsg('');

    chrome.runtime.sendMessage({ type: 'START', tabId: tab.id, tabUrl: tab.url }, function(resp) {
      if (chrome.runtime.lastError) {
        setMsg('Could not start: ' + chrome.runtime.lastError.message, 'error');
        btnStart.disabled = false;
        btnStop.style.display = 'none';
      }
    });

    pollInterval = setInterval(pollStatus, 1000);
  });
});

btnStop.addEventListener('click', function() {
  chrome.runtime.sendMessage({ type: 'STOP' }, function() {
    setMsg('Stopping after current lesson...', '');
  });
});

// If scraping is already in progress when popup opens, resume polling
chrome.runtime.sendMessage({ type: 'STATUS' }, function(state) {
  if (state && state.running) {
    btnStart.disabled = true;
    btnStop.style.display = 'inline-block';
    updateUI(state);
    pollInterval = setInterval(pollStatus, 1000);
  }
});
