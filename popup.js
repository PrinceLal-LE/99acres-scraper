// popup.js
const scrapeBtn = document.getElementById('scrapeBtn');
const clearBtn = document.getElementById('clearBtn');
const autoScrapeBtn = document.getElementById('autoScrapeBtn');
const preview = document.getElementById('preview');
const statusText = document.getElementById('statusText');
const downloadCsv = document.getElementById('downloadCsv');
const downloadXlsx = document.getElementById('downloadXlsx');
const downloadLog = document.getElementById('downloadLog');

let lastResult = { items: [], errors: [] };

function escapeHtml(s){ return (s+'').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

async function execInTab(fn){
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if(!tab) throw new Error('No active tab');
  const res = await chrome.scripting.executeScript({ target:{ tabId: tab.id }, func: fn });
  return res[0].result;
}

async function callScrape(){
  statusText.innerText = 'Scraping...';
  try {
    const res = await execInTab(() => (window.scraper && typeof window.scraper.scrapeAll==='function') ? window.scraper.scrapeAll() : { error: 'scraper not available' });
    if(res && res.error){
      statusText.innerText = 'Error: ' + res.error;
      preview.innerHTML = `<div class="muted">Error: ${escapeHtml(res.error)}</div>`;
      lastResult = { items: [], errors: [res.error] };
      downloadCsv.disabled = true; downloadXlsx.disabled = true; downloadLog.disabled = false;
      return;
    }
    lastResult = { items: res.items || [], errors: res.errors || [] };
    statusText.innerText = `Found ${lastResult.items.length} items. ${lastResult.errors.length ? lastResult.errors.length + ' errors' : ''}`;
    renderPreview(lastResult.items);
    downloadCsv.disabled = lastResult.items.length === 0;
    downloadXlsx.disabled = lastResult.items.length === 0;
    downloadLog.disabled = lastResult.errors.length === 0;
  } catch(e){
    statusText.innerText = 'Failed: ' + e.message;
    preview.innerHTML = `<div class="muted">Exception: ${escapeHtml(e.message)}</div>`;
    lastResult = { items: [], errors: [e.message] };
    downloadCsv.disabled = true; downloadXlsx.disabled = true; downloadLog.disabled = false;
  }
}

function renderPreview(items){
  if(!items || items.length===0){ preview.innerHTML = '<div class="muted">No items found.</div>'; return; }
  const orderedKeys = [
    'property_id','title','link','listing_type','agent_name','price','area_type','total_area',
    'listing_date','expiry_date','score','missing_data_count','credit','locality_percentage','is_verified'
  ];
  const tbl = document.createElement('table');
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  orderedKeys.forEach(k => { const th = document.createElement('th'); th.innerText = k; headerRow.appendChild(th); });
  thead.appendChild(headerRow); tbl.appendChild(thead);
  const tbody = document.createElement('tbody');
  items.forEach(it => {
    const tr = document.createElement('tr');
    orderedKeys.forEach(k => {
      const td = document.createElement('td');
      let v = it[k];
      if(v===undefined||v===null) v='';
      if(typeof v==='object') v = JSON.stringify(v);
      td.innerText = v;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  tbl.appendChild(tbody);
  preview.innerHTML = ''; preview.appendChild(tbl);
}

function objectsToCsvWithOrder(items, orderedKeys){
  const rows = [orderedKeys.join(',')];
  items.forEach(it => {
    const row = orderedKeys.map(k => {
      let v = it[k];
      if(v===undefined||v===null) v='';
      if(typeof v==='object') v = JSON.stringify(v);
      v = String(v).replace(/"/g,'""');
      if(v.indexOf(',')>=0 || v.indexOf('"')>=0 || v.indexOf('\n')>=0) return `"${v}"`;
      return v;
    }).join(',');
    rows.push(row);
  });
  return rows.join('\n');
}

function downloadBlob(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function downloadCsvFile(items, filename='listings.csv'){
  const orderedKeys = [
    'property_id','title','link','listing_type','agent_name','price','area_type','total_area',
    'listing_date','expiry_date','score','missing_data_count','credit','locality_percentage','is_verified'
  ];
  const csv = objectsToCsvWithOrder(items, orderedKeys);
  const blob = new Blob([csv], { type:'text/csv;charset=utf-8;' });
  downloadBlob(blob, filename);
}

function downloadXlsxFile(items, filename='listings.xlsx'){
  const orderedKeys = [
    'property_id','title','link','listing_type','agent_name','price','area_type','total_area',
    'listing_date','expiry_date','score','missing_data_count','credit','locality_percentage','is_verified'
  ];
  const wsData = [orderedKeys];
  items.forEach(it => wsData.push(orderedKeys.map(k => {
    let v = it[k]; if(v===undefined||v===null) v=''; if(typeof v==='object') v = JSON.stringify(v); return v;
  })));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'Listings');
  if(lastResult.errors && lastResult.errors.length){
    const logSheet = XLSX.utils.aoa_to_sheet([['Error log'], ...lastResult.errors.map(e => [e])]);
    XLSX.utils.book_append_sheet(wb, logSheet, 'Log');
  }
  const wbout = XLSX.write(wb, { bookType:'xlsx', type:'array' });
  const blob = new Blob([wbout], { type:'application/octet-stream' });
  downloadBlob(blob, filename);
}

function downloadLogFile(errors, filename='scrape-log.txt'){
  const now = new Date().toISOString();
  const text = `Scrape log - ${now}\n\n` + (errors && errors.length ? errors.join('\n') : 'No errors');
  const blob = new Blob([text], { type:'text/plain' });
  downloadBlob(blob, filename);
}

// clear highlights
clearBtn.addEventListener('click', async () => {
  try {
    await execInTab(() => { if(window.scraper && typeof window.scraper.clearHighlights === 'function'){ window.scraper.clearHighlights(); return { ok:true }; } return { ok:false, error:'scraper not loaded' }; });
    statusText.innerText = 'Highlights cleared.'; preview.innerHTML=''; downloadCsv.disabled=true; downloadXlsx.disabled=true; downloadLog.disabled=true;
  } catch(e) { statusText.innerText = 'Error clearing highlights: ' + e.message; }
});

// scrape current page
scrapeBtn.addEventListener('click', async () => { await callScrape(); });

// auto scrape using content.nextPage (which waits for DOM stability)
autoScrapeBtn.addEventListener('click', async () => {
  statusText.innerText = "Auto scraping started...";
  lastResult = { items: [], errors: [] };

  try {
    const [tab] = await chrome.tabs.query({ active:true, currentWindow:true });
    if(!tab) throw new Error('No active tab');

    const visited = new Set();
    const repeatLimit = 3;
    const repeatCounts = {};
    let pageCount = 0;

    while(true){
      // scrape current page and wait until content is stable (content.scrapeAll already waits)
      const scrapeRes = await chrome.scripting.executeScript({ target:{ tabId: tab.id }, func: () => (window.scraper && typeof window.scraper.scrapeAll==='function') ? window.scraper.scrapeAll() : { error:'scraper not available' } }).then(r => r[0].result);
      if(!scrapeRes) throw new Error('No result from scrapeAll');
      if(scrapeRes.error){ lastResult.errors.push(scrapeRes.error); break; }

      // get identity snapshot (page number or url)
      const identity = await chrome.scripting.executeScript({ target:{ tabId: tab.id }, func: () => {
        const cont = document.querySelector('#responceWrapper');
        const snippet = cont ? (cont.innerText || '').slice(0,300) : '';
        return {
          pageNumber: (window.scraper && typeof window.scraper.getCurrentPageNumber==='function') ? window.scraper.getCurrentPageNumber() : null,
          listingCount: (window.scraper && typeof window.scraper.getListingCount==='function') ? window.scraper.getListingCount() : 0,
          url: location.href,
          snippet
        };
      }}).then(r => r[0].result);

      const pageId = identity.pageNumber !== null ? `p:${identity.pageNumber}` : `u:${identity.url}`;
      repeatCounts[pageId] = (repeatCounts[pageId] || 0) + 1;
      if(visited.has(pageId)){
        if(repeatCounts[pageId] > repeatLimit){ lastResult.errors.push(`Seen page ${pageId} > ${repeatLimit} times — stopping.`); statusText.innerText = `Stopping due to repeated page (${pageId}).`; break; }
        statusText.innerText = `Skipping duplicate page ${pageId} (seen ${repeatCounts[pageId]} times)`;
      } else {
        visited.add(pageId);
        lastResult.items.push(...(scrapeRes.items || []));
        lastResult.errors.push(...(scrapeRes.errors || []));
        pageCount++; statusText.innerText = `Scraped pages: ${pageCount}. Collected items: ${lastResult.items.length}`;
      }

      // click next and let content.nextPage wait for DOM changes and stabilization
      const clickRes = await chrome.scripting.executeScript({ target:{ tabId: tab.id }, func: () => (window.scraper && typeof window.scraper.nextPage === 'function') ? window.scraper.nextPage() : { clicked:false, reason:'no_scraper' } }).then(r => r[0].result);

      if(!clickRes || !clickRes.clicked){ statusText.innerText = `Finished - no more pages (reason: ${clickRes ? clickRes.reason : 'no response'})`; break; }

      // nextPage already waited for the content to be stable before returning, so loop continues to scrape new page
      // small pause for safety
      await new Promise(r => setTimeout(r, 400));
    }

    // dedupe final items (property_id > link > title+price)
    const seen = new Set(); const deduped = [];
    for(const it of lastResult.items){
      const id = (it.property_id||'').toString().trim();
      const link = (it.link||'').toString().trim();
      const tl = ((it.title||'').toString().trim() + '||' + (it.price||'').toString().trim()).slice(0,300);
      const key = id || link || tl || ((it.raw||'').toString().slice(0,120));
      if(!seen.has(key)){ seen.add(key); deduped.push(it); }
    }
    const dupCount = lastResult.items.length - deduped.length;
    lastResult.items = deduped;

    statusText.innerText = `Finished. Total unique items: ${lastResult.items.length}` + (dupCount ? ` | Removed duplicates: ${dupCount}` : '');
    renderPreview(lastResult.items);
    downloadCsv.disabled = lastResult.items.length === 0;
    downloadXlsx.disabled = lastResult.items.length === 0;
    downloadLog.disabled = lastResult.errors.length === 0;

  } catch(e){
    statusText.innerText = "Error: " + e.message;
    lastResult.errors.push(e.message);
    downloadLog.disabled = false;
  }
});

// downloads
downloadCsv.addEventListener('click', () => { if(!lastResult.items || !lastResult.items.length) return; downloadCsvFile(lastResult.items, 'listings.csv'); });
downloadXlsx.addEventListener('click', () => { if(!lastResult.items || !lastResult.items.length) return; downloadXlsxFile(lastResult.items, 'listings.xlsx'); });
downloadLog.addEventListener('click', () => { downloadLogFile(lastResult.errors || [], 'scrape-log.txt'); });
