// content.js
(function(){
    if (window.__listingScraperInjected) return;
    window.__listingScraperInjected = true;
  
    // Small floating UI
    const float = document.createElement('div');
    float.id = 'ls-float';
    float.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;font-family:Arial,sans-serif';
    document.documentElement.appendChild(float);
  
    const btn = document.createElement('button');
    btn.innerText = 'Listing Scraper';
    btn.style.cssText = 'background:#0b5cff;color:white;padding:8px 10px;border-radius:8px;border:0;cursor:pointer;box-shadow:0 4px 10px rgba(0,0,0,0.2)';
    float.appendChild(btn);
  
    const style = document.createElement('style');
    style.innerHTML = `
      .ls-highlight{ outline:3px solid rgba(255,200,0,0.95) !important; background: rgba(255,255,0,0.03) !important; }
      .ls-badge{ position:absolute; background:#ffcc00; color:#111; font-weight:600; padding:2px 6px; border-radius:6px; transform:translateY(-50%); top:6px; left:6px; z-index:10000000; font-size:12px; }
    `;
    document.head.appendChild(style);
  
    btn.onclick = () => { const s = document.getElementById('ls-status'); if(s) s.style.display = s.style.display === 'none' ? 'block' : 'none'; };
  
    // ---------- utilities ----------
    function norm(s){ if (s===undefined||s===null) return ''; return String(s).replace(/\r/g,' ').replace(/\n+/g,' ').replace(/\s+/g,' ').trim(); }
    function findPropertyId(text){
      if(!text) return '';
      const m = text.match(/\b([A-Z]{1,2}\d{4,9})\b/);
      if(m) return m[1];
      const m2 = text.match(/(?:Listing\s*ID|ID|Ref)[:#]?\s*([A-Za-z0-9\-]+)/i);
      if(m2) return m2[1];
      return '';
    }
    function findArea(text){
      if(!text) return '';
      const m = text.match(/(\d{1,3}(?:[,\d]*)(?:\.\d+)?)(?:\s*(sq\.?ft|sqft|sq\.?m|sqm|m2|acre|ac))?/i);
      if(m) return m[1].replace(/,/g,'') + (m[2] ? (' ' + m[2]) : '');
      return '';
    }
    function findPrice(text){
      if(!text) return '';
      const m = text.match(/(Rs[\s]?[0-9,.\sKkMmCrorecrore₹]+|₹\s*[0-9,.,,]+|[0-9,.,]+(?:\s?(?:crore|lakh|lac|k|K|m|M)))/i);
      if(m) return m[0].trim();
      const m2 = text.match(/Price[:\s]*([^\|\n]+)/i);
      if(m2) return m2[1].trim();
      return '';
    }
    function findCredits(text){
      if(!text) return '';
      const m = text.match(/Listing\s*Price[^0-9]*([\d,.]+)\s*Credits/i) || text.match(/([\d,.]+)\s*Credits/i);
      return m ? m[1] : '';
    }
    function findScore(text){
      if(!text) return '';
      const m = text.match(/(\d{1,3}\s*%)/);
      if(m) return m[1].trim();
      if(/property score/i.test(text)){
        const s = text.match(/Property score[^|.\n]*/i);
        return s ? s[0].trim() : '';
      }
      return '';
    }
    function findDate(text, label){
      if(!text) return '';
      const re = new RegExp(label + '\\s*[:\\-\\s]*([0-9]{1,2}\\s+\\w+\\s+[0-9]{4}|[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{2,4}|\\w+\\s+\\d{1,2},\\s*\\d{4})', 'i');
      const m = text.match(re);
      return m ? m[1].trim() : '';
    }
    function findVerified(text){
      if(!text) return '';
      if(/\bactive\b/i.test(text)) return 'Active';
      if(/\bverified\b/i.test(text)) return 'Verified';
      if(/\bapproved\b/i.test(text)) return 'Approved';
      return '';
    }
  
    // Wait until an element's subtree is stable (no mutations for `stableMs`) or timeout
    function waitForStableElement(el, { stableMs = 500, timeoutMs = 20000 } = {}) {
      return new Promise((resolve) => {
        if (!el) return resolve({ ok: false, reason: 'no_element' });
        let timer = null;
        let timedOut = false;
        const obs = new MutationObserver(() => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            obs.disconnect();
            if (!timedOut) resolve({ ok: true });
          }, stableMs);
        });
        // initial start: wait stableMs in case things are already steady
        timer = setTimeout(() => {
          obs.disconnect();
          if (!timedOut) resolve({ ok: true });
        }, stableMs);
        obs.observe(el, { childList: true, subtree: true, characterData: true });
        // overall timeout
        setTimeout(() => {
          timedOut = true;
          try { obs.disconnect(); } catch(e){}
          resolve({ ok: false, reason: 'timeout' });
        }, timeoutMs);
      });
    }
  
    // ---------- field extraction ----------
    function extractFields(listingEl, errors){
      try {
        const out = {
          property_id: '',
          title: '',
          link: '',
          listing_type: '',
          agent_name: '',
          price: '',
          area_type: '',
          total_area: '',
          listing_date: '',
          expiry_date: '',
          score: '',
          missing_data_count: 0,
          credit: '',
          locality_percentage: '',
          is_verified: ''
        };
  
        const raw = norm(listingEl.innerText || '');
        out.property_id = findPropertyId(raw) || '';
  
        // title & link
        const titleAnchor = listingEl.querySelector('a[href]') || listingEl.querySelector('h1,h2,h3,.title,.listing-title');
        if(titleAnchor){
          out.title = norm(titleAnchor.textContent || titleAnchor.innerText || '') || out.title;
          if(titleAnchor.tagName && titleAnchor.tagName.toLowerCase()==='a' && titleAnchor.href) out.link = titleAnchor.href;
        }
        if(!out.link){
          const allA = listingEl.querySelectorAll('a[href]');
          for(const a of allA){
            try { if(a.href && (a.href.includes('listing') || (out.property_id && a.href.includes(out.property_id)))) { out.link = a.href; break; } } catch(e){}
          }
        }
  
        const badge = listingEl.querySelector('.badge,.label,.listing-type,.type,small');
        if(badge) out.listing_type = norm(badge.textContent || '');
  
        const mAgent = raw.match(/Assigned\s*to\s*[:\-]?\s*([A-Za-z0-9\s\.\-]+)/i);
        if(mAgent) out.agent_name = mAgent[1].trim();
        else {
          const elAgent = Array.from(listingEl.querySelectorAll('*')).find(n => /assigned to|agent|seller|posted by|owner/i.test(n.textContent||''));
          if(elAgent){
            const mm = (elAgent.textContent||'').match(/(?:Assigned\s*to|Agent|Seller|Owner)[:\s\-]*([A-Za-z0-9\s\.\-]+)/i);
            if(mm) out.agent_name = mm[1].trim();
          }
        }
  
        out.price = findPrice(raw);
        const areaTypeMatch = raw.match(/(Super built-?up Area|Carpet Area|Built[-\s]*up Area|Plot Area|Area Type|Area)/i);
        out.area_type = areaTypeMatch ? areaTypeMatch[1] : ( /super built/i.test(raw) ? 'Super built-up Area' : ( /carpet/i.test(raw) ? 'Carpet Area' : '') );
        out.total_area = findArea(raw);
  
        out.listing_date = findDate(raw, 'Posted On') || findDate(raw, 'Posted') || '';
        out.expiry_date = findDate(raw, 'Expiry On') || findDate(raw, 'Expiry') || '';
        out.score = findScore(raw) || '';
        out.credit = findCredits(raw) || '';
  
        const localityMatch = raw.match(/Locality[^:\n]*[:\s]*([0-9]{1,3}\s*%)/i) || raw.match(/\b([0-9]{1,3}\s*%)\b/);
        if(localityMatch) out.locality_percentage = localityMatch[1].trim();
  
        out.is_verified = findVerified(raw) || '';
  
        if(!out.title){
          const firstLine = (listingEl.innerText || '').split('\n').map(s=>s.trim()).filter(Boolean)[0] || '';
          out.title = norm(firstLine);
        }
  
        if(!out.property_id){
          const pid = listingEl.getAttribute('data-id') || listingEl.getAttribute('data-listing-id') || (listingEl.dataset && (listingEl.dataset.id || listingEl.dataset.listingId));
          if(pid) out.property_id = pid;
        }
  
        const important = ['property_id','title','link','listing_type','agent_name','price','total_area','listing_date','expiry_date'];
        let missing = 0;
        important.forEach(k => { if(!out[k] || out[k].toString().trim()==='') missing++; });
        out.missing_data_count = missing;
  
        return out;
      } catch(e){
        errors.push('extractFields error: ' + (e && e.message));
        return {
          property_id:'', title: norm(listingEl.innerText||'').slice(0,120), link:'', listing_type:'', agent_name:'', price:'', area_type:'', total_area:'', listing_date:'', expiry_date:'', score:'', missing_data_count:1, credit:'', locality_percentage:'', is_verified:''
        };
      }
    }
  
    // ---------- scrapeAll (waits until container stable) ----------
    async function scrapeAll(){
      const errors = [];
      const container = document.querySelector('#responceWrapper.component__responceWrapper') || document.getElementById('responceWrapper') || document.querySelector('.component__responceWrapper');
      if (!container) {
        errors.push('Container #responceWrapper / .component__responceWrapper not found');
        return { items: [], errors };
      }
  
      // Wait until container is stable (no DOM changes for 500ms) — helpful when content just loaded
      await waitForStableElement(container, { stableMs: 500, timeoutMs: 15000 });
  
      const nodes = Array.from(container.querySelectorAll('div.pageComponent.component__listingTupple'));
      const items = nodes.map(node => extractFields(node, errors));
  
      // Visual: apply highlights/badges
      nodes.forEach((n, i) => {
        n.classList.add('ls-highlight');
        let badge = n.querySelector('.ls-badge');
        if (!badge) {
          badge = document.createElement('div');
          badge.className = 'ls-badge';
          if (getComputedStyle(n).position === 'static') n.style.position = 'relative';
          n.appendChild(badge);
        }
        badge.innerText = `#${i+1}`;
      });
  
      return { items, errors };
    }
  
    // ---------- nextPage: click and wait for container mutation (returns promise) ----------
    async function nextPage() {
      try {
        // find pagination container & next control
        const paginationContainer = document.querySelector('.pagination__srpPagination') || document.querySelector('#pagination') || document.querySelector('.pagination');
        let clicked = false;
        let reason = 'no_next_found';
  
        // choose target for observing changes - prefer response container
        const observeTarget = document.querySelector('#responceWrapper.component__responceWrapper') || document.getElementById('responceWrapper') || document.querySelector('.component__responceWrapper') || document.body;
  
        const getClickableAndClick = (el) => {
          if (!el) return false;
          // prefer anchors with text 'next'
          const anchors = Array.from(el.querySelectorAll('a'));
          for (const a of anchors) {
            if (a.textContent && a.textContent.trim().toLowerCase().includes('next')) {
              a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
              reason = 'next_text_anchor';
              return true;
            }
          }
          // numeric bubbles
          const bubbles = Array.from(el.querySelectorAll('.pagination__srpPageBubble a'));
          if (bubbles && bubbles.length) {
            let activeIndex = -1;
            bubbles.forEach((b, i) => {
              if (b.classList && b.classList.contains('pagination__active')) activeIndex = i;
              if (b.getAttribute && b.getAttribute('aria-current') === 'true') activeIndex = i;
            });
            if (activeIndex === -1) {
              const activeNum = (el.querySelector('.caption_strong_large') || {}).textContent || null;
              // fallback: try to match number texts
              bubbles.forEach((b, i) => { const n = parseInt((b.textContent || '').trim(), 10); if (!isNaN(n) && activeNum && activeNum.includes(String(n))) activeIndex = i; });
            }
            if (activeIndex >= 0 && activeIndex < bubbles.length - 1) {
              bubbles[activeIndex + 1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
              reason = 'next_bubble';
              return true;
            }
          }
          // rel=next
          const relNext = el.querySelector('a[rel="next"]');
          if (relNext) {
            relNext.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            reason = 'rel_next';
            return true;
          }
          return false;
        };
  
        if (paginationContainer) {
          clicked = getClickableAndClick(paginationContainer);
        }
  
        if (!clicked) {
          // global fallback
          const globalRelNext = document.querySelector('a[rel="next"], button[aria-label="Next"], a[aria-label="Next"]');
          if (globalRelNext) {
            globalRelNext.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            reason = 'global_next';
            clicked = true;
          }
        }
  
        if (!clicked) return { clicked: false, reason };
  
        // We clicked. Now wait for observeTarget to show changes
        // We'll wait until the target is stable (no additional mutations) for 500ms or timeout
        const result = await waitForStableElement(observeTarget, { stableMs: 500, timeoutMs: 20000 });
        if (result.ok) return { clicked: true, reason: reason };
        return { clicked: true, reason: 'clicked_but_no_change_' + (result.reason || 'unknown') };
      } catch (err) {
        return { clicked: false, reason: 'error:' + (err && err.message) };
      }
    }
  
    // ---------- expose API ----------
    window.scraper = {
      scrapeAll,
      nextPage,
      getListingCount: () => {
        const container = document.querySelector('#responceWrapper.component__responceWrapper') || document.getElementById('responceWrapper') || document.querySelector('.component__responceWrapper');
        if(!container) return 0;
        return Array.from(container.querySelectorAll('div.pageComponent.component__listingTupple')).length;
      },
      getCurrentPageNumber: () => {
        const caption = document.querySelector('.pagination__srpPagination .caption_strong_large') || document.querySelector('.caption_strong_large') || document.querySelector('#pagination .caption_strong_large');
        if (caption && caption.textContent) {
          const m = caption.textContent.match(/page\s*(\d+)/i);
          if (m && m[1]) return parseInt(m[1], 10);
        }
        const activeBubble = document.querySelector('.pagination__srpPageBubble .pagination__active') || document.querySelector('.pagination__srpPageBubble a[aria-current="true"]');
        if (activeBubble && activeBubble.textContent) {
          const num = parseInt(activeBubble.textContent.trim(), 10);
          if (!isNaN(num)) return num;
        }
        const anyCaption = Array.from(document.querySelectorAll('div,span')).find(n=>/page\s*\d+\s*of\s*\d+/i.test(n.textContent||''));
        if (anyCaption) {
          const m = anyCaption.textContent.match(/page\s*(\d+)/i);
          if (m && m[1]) return parseInt(m[1], 10);
        }
        return null;
      },
      clearHighlights: () => {
        document.querySelectorAll('.ls-highlight').forEach(n => n.classList.remove('ls-highlight'));
        document.querySelectorAll('.ls-badge').forEach(b => b.remove());
      }
    };
  
  })(); 
  