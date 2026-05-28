/* ==========================================================================
   APP STATE
   ========================================================================== */
let allDiscounts = [];
let filteredDiscounts = [];
let currentCategory = 'all';
let currentEventSource = null;
let scrapeStartTime = null;

// Dynamic API URL Router (uses local relative path when testing locally, or your Railway backend URL when hosted on FTP)
const API_BASE_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? ''
  : 'https://scraper-production-2561.up.railway.app';

// DOM Elements
const bodyEl = document.documentElement;
const homeView = document.getElementById('home-view');
const consoleView = document.getElementById('console-view');
const resultsView = document.getElementById('results-view');

const searchForm = document.getElementById('search-form');
const storeInput = document.getElementById('store-input');
const suggestionsBox = document.getElementById('suggestions-box');
const clearSearchBtn = document.getElementById('clear-search-btn');
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const lastScrapedBtn = document.getElementById('last-scraped-btn');

const consoleStoreName = document.getElementById('console-store-name');
const consoleLogBody = document.getElementById('console-log-body');
const stopScraperBtn = document.getElementById('stop-scraper-btn');
const loaderText = document.getElementById('loader-text');

const resultsSearchInput = document.getElementById('results-search-input');
const clearResultsSearch = document.getElementById('clear-results-search');
const categoryTabsContainer = document.getElementById('results-category-tabs');
const productsGrid = document.getElementById('products-grid');
const noResultsView = document.getElementById('no-results-view');
const statsText = document.getElementById('stats-text');
const validityInfo = document.getElementById('validity-info');

const downloadJsonBtn = document.getElementById('download-json-btn');
const downloadCsvBtn = document.getElementById('download-csv-btn');
const newScrapeBtn = document.getElementById('new-scrape-btn');
const logoBackHome = document.getElementById('logo-back-home');

const aboutModal = document.getElementById('about-modal');
const navAboutLink = document.getElementById('nav-about-link');
const footerHowLink = document.getElementById('footer-how-link');
const closeButtons = document.querySelectorAll('#close-modal-btn, #close-modal-btn-ok');

/* ==========================================================================
   INITIALIZATION
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  setupEventListeners();
  checkLastScraped(true); // Quietly check on load if last scraped exists
});

/* ==========================================================================
   THEME STYLING MANAGER
   ========================================================================== */
function initTheme() {
  const savedTheme = localStorage.getItem('theme') || 'light';
  bodyEl.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);
}

function toggleTheme() {
  const currentTheme = bodyEl.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  bodyEl.setAttribute('data-theme', newTheme);
  localStorage.setItem('theme', newTheme);
  updateThemeIcon(newTheme);
}

function updateThemeIcon(theme) {
  const icon = themeToggleBtn.querySelector('i');
  if (theme === 'dark') {
    icon.className = 'fa-solid fa-sun';
  } else {
    icon.className = 'fa-solid fa-moon';
  }
}

/* ==========================================================================
   EVENT LISTENERS
   ========================================================================== */
function setupEventListeners() {
  // Theme Toggle
  themeToggleBtn.addEventListener('click', toggleTheme);

  // Search input behaviors
  storeInput.addEventListener('input', () => {
    toggleClearButton();
    showSuggestions();
  });
  
  storeInput.addEventListener('focus', showSuggestions);
  
  // Hide suggestions when clicking outside
  document.addEventListener('click', (e) => {
    if (!storeInput.contains(e.target) && !suggestionsBox.contains(e.target)) {
      hideSuggestions();
    }
  });

  // Suggestion item selection
  const suggestionItems = document.querySelectorAll('.suggestion-item');
  suggestionItems.forEach(item => {
    item.addEventListener('click', () => {
      const val = item.getAttribute('data-value');
      storeInput.value = val;
      toggleClearButton();
      hideSuggestions();
      // Auto submit
      triggerScrape(val);
    });
  });

  // Form Submit
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const store = storeInput.value.trim();
    if (store) {
      triggerScrape(store);
    }
  });

  // Clear search input
  clearSearchBtn.addEventListener('click', () => {
    storeInput.value = '';
    storeInput.focus();
    toggleClearButton();
  });

  // "I'm Feeling Lucky" behaves like a random border-store scrapers launcher
  document.getElementById('lucky-btn').addEventListener('click', () => {
    const stores = ['47574', 'Kleve', '48529', '46395', '47608'];
    const randomStore = stores[Math.floor(Math.random() * stores.length)];
    storeInput.value = randomStore;
    toggleClearButton();
    triggerScrape(randomStore);
  });

  // Footer / Header Note fast suggest links
  document.querySelectorAll('.suggest-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const val = link.getAttribute('data-value');
      storeInput.value = val;
      toggleClearButton();
      triggerScrape(val);
    });
  });

  // Load last scraped
  lastScrapedBtn.addEventListener('click', (e) => {
    e.preventDefault();
    checkLastScraped(false); // Explicit click, so alert if none
  });

  // Stop scraper execution
  stopScraperBtn.addEventListener('click', abortScraper);

  // Results live filter search
  resultsSearchInput.addEventListener('input', () => {
    toggleClearResultsSearch();
    filterDiscounts();
  });

  clearResultsSearch.addEventListener('click', () => {
    resultsSearchInput.value = '';
    toggleClearResultsSearch();
    filterDiscounts();
  });

  // Downloads / Back Controls
  downloadJsonBtn.addEventListener('click', exportJSON);
  downloadCsvBtn.addEventListener('click', exportCSV);
  
  newScrapeBtn.addEventListener('click', showHome);
  logoBackHome.addEventListener('click', showHome);

  // Modal event listeners
  navAboutLink.addEventListener('click', (e) => { e.preventDefault(); openAbout(); });
  footerHowLink.addEventListener('click', (e) => { e.preventDefault(); openAbout(); });
  closeButtons.forEach(btn => btn.addEventListener('click', closeAbout));
  
  // Close modal clicking background shadow
  aboutModal.addEventListener('click', (e) => {
    if (e.target === aboutModal) closeAbout();
  });

  // Suggestion filters empty state clear
  document.getElementById('clear-filters-btn').addEventListener('click', () => {
    resultsSearchInput.value = '';
    currentCategory = 'all';
    toggleClearResultsSearch();
    updateTabActiveState();
    filterDiscounts();
  });
}

/* ==========================================================================
   VIEW TOGGLES
   ========================================================================== */
function showHome() {
  homeView.classList.remove('hidden');
  consoleView.classList.add('hidden');
  resultsView.classList.add('hidden');
  document.getElementById('main-footer').classList.remove('hidden');
}

function showConsole(storeName) {
  consoleStoreName.textContent = storeName;
  homeView.classList.add('hidden');
  consoleView.classList.remove('hidden');
  resultsView.classList.add('hidden');
  document.getElementById('main-footer').classList.add('hidden');
}

function showResults() {
  homeView.classList.add('hidden');
  consoleView.classList.add('hidden');
  resultsView.classList.remove('hidden');
  document.getElementById('main-footer').classList.add('hidden');
}

/* ==========================================================================
   MODAL DIALOG
   ========================================================================== */
function openAbout() {
  aboutModal.classList.add('active');
}
function closeAbout() {
  aboutModal.classList.remove('active');
}

/* ==========================================================================
   STORE INPUT DYNAMICS
   ========================================================================== */
function toggleClearButton() {
  if (storeInput.value.length > 0) {
    clearSearchBtn.style.display = 'flex';
  } else {
    clearSearchBtn.style.display = 'none';
  }
}

function showSuggestions() {
  suggestionsBox.style.display = 'block';
}

function hideSuggestions() {
  suggestionsBox.style.display = 'none';
}

/* ==========================================================================
   LAST SCRAPED PERSISTENCE
   ========================================================================== */
async function checkLastScraped(quietMode = false) {
  try {
    const response = await fetch(`${API_BASE_URL}/api/discounts`);
    const data = await response.json();
    
    if (data.success && data.discounts && data.discounts.length > 0) {
      allDiscounts = data.discounts;
      if (!quietMode) {
        // Log validity and render
        parseCategories();
        filterDiscounts();
        showResults();
        
        // Form statistics
        const validity = allDiscounts[0]?.validity || 'Offers list';
        validityInfo.innerHTML = `<i class="fa-solid fa-calendar-days"></i> ${validity}`;
        statsText.textContent = `About ${allDiscounts.length} results loaded from cache.`;
      }
    } else {
      if (!quietMode) {
        alert('No previously scraped discounts found. Please enter a store and start a new scrape!');
      }
    }
  } catch (error) {
    console.error('Failed to load cached discounts:', error);
    if (!quietMode) {
      alert('Failed to connect to backend server.');
    }
  }
}

/* ==========================================================================
   SCRAPER SSE WORKER INTEGRATION
   ========================================================================== */
function triggerScrape(store) {
  showConsole(store);
  
  // Reset logs
  consoleLogBody.innerHTML = '';
  appendConsoleLog('[System] Initiating Playwright runner in background...');
  appendConsoleLog(`[System] Store search: "${store}"`);
  
  scrapeStartTime = Date.now();
  loaderText.textContent = 'Launching browser and setting up store catalog...';
  stopScraperBtn.style.display = 'flex';

  // Open EventSource SSE Connection
  const streamUrl = `${API_BASE_URL}/api/scrape-stream?store=${encodeURIComponent(store)}`;
  currentEventSource = new EventSource(streamUrl);

  // Stream logs and completion events from default message stream
  currentEventSource.onmessage = (e) => {
    try {
      const data = JSON.parse(e.data);
      
      if (data.type === 'log') {
        appendConsoleLog(data.message);
        
        // Update the footer text with last notable log
        if (data.message.includes('Navigating to')) {
          loaderText.textContent = 'Navigating to Trinkgut website offers page...';
        } else if (data.message.includes('Selecting store')) {
          loaderText.textContent = `Searching and selecting store "${store}"...`;
        } else if (data.message.includes('Successfully scraped')) {
          loaderText.textContent = 'Scraping successfully complete! Loading deals...';
        } else if (data.message.includes('Scrolling page')) {
          loaderText.textContent = 'Scrolling through dynamic drink containers...';
        }
      } else if (data.type === 'error') {
        appendConsoleLog(`❌ Scraper Error: ${data.message}`, 'error-log');
        loaderText.textContent = 'Scraper stopped with errors.';
        stopScraperBtn.style.display = 'none';
        currentEventSource.close();
      } else if (data.type === 'complete') {
        appendConsoleLog(`🎉 Complete! Received ${data.discounts.length} products.`);
        
        allDiscounts = data.discounts;
        currentEventSource.close();
        
        // Calculate search duration in seconds
        const durationSeconds = ((Date.now() - scrapeStartTime) / 1000).toFixed(1);
        
        // Render
        setTimeout(() => {
          parseCategories();
          filterDiscounts();
          showResults();
          
          // Stats & Validity Details
          const validity = allDiscounts[0]?.validity || 'Regional deals';
          validityInfo.innerHTML = `<i class="fa-solid fa-calendar-days"></i> ${validity}`;
          statsText.textContent = `About ${allDiscounts.length} results (${durationSeconds} seconds)`;
        }, 800);
      }
    } catch (err) {
      appendConsoleLog(`[Raw Stream] ${e.data}`);
    }
  };

  // Keep native error solely to track actual network dropouts
  currentEventSource.onerror = (e) => {
    // If the event source was already closed on completion or scraper error, ignore this native retry trigger
    if (currentEventSource.readyState === EventSource.CLOSED) {
      return;
    }
    
    appendConsoleLog('❌ Connection Error: Lost connection to scraper server.', 'error-log');
    loaderText.textContent = 'Connection closed.';
    stopScraperBtn.style.display = 'none';
    currentEventSource.close();
  };
}

function abortScraper() {
  if (currentEventSource) {
    currentEventSource.close();
    appendConsoleLog('❌ Scraping session was cancelled by user.', 'error-log');
    loaderText.textContent = 'Scraper terminated.';
    stopScraperBtn.style.display = 'none';
    
    setTimeout(() => {
      showHome();
    }, 1500);
  }
}

function appendConsoleLog(text, className = '') {
  const line = document.createElement('div');
  line.className = `log-line ${className}`;
  line.textContent = text;
  consoleLogBody.appendChild(line);
  
  // Auto-scroll terminal log body
  consoleLogBody.scrollTop = consoleLogBody.scrollHeight;
}

/* ==========================================================================
   RESULTS FILTERING & RENDERING ENGINE
   ========================================================================== */
function toggleClearResultsSearch() {
  if (resultsSearchInput.value.length > 0) {
    clearResultsSearch.style.display = 'block';
  } else {
    clearResultsSearch.style.display = 'none';
  }
}

// Generate tabs dynamically based on scraped categories
function parseCategories() {
  const categories = new Set();
  allDiscounts.forEach(item => {
    if (item.category) categories.add(item.category);
  });

  // Re-generate tabs
  categoryTabsContainer.innerHTML = `
    <button class="tab-item ${currentCategory === 'all' ? 'active' : ''}" data-category="all">
      <i class="fa-solid fa-magnifying-glass"></i> All Deals
    </button>
  `;

  // Sort and append category icons/names
  Array.from(categories).sort().forEach(cat => {
    let iconClass = 'fa-solid fa-glass-water';
    if (cat.toLowerCase().includes('bier')) iconClass = 'fa-solid fa-beer-mug-empty';
    else if (cat.toLowerCase().includes('fris')) iconClass = 'fa-solid fa-bottle-water';
    else if (cat.toLowerCase().includes('wijn')) iconClass = 'fa-solid fa-wine-glass';
    else if (cat.toLowerCase().includes('sterk')) iconClass = 'fa-solid fa-whiskey-glass';
    
    const button = document.createElement('button');
    button.className = `tab-item ${currentCategory === cat ? 'active' : ''}`;
    button.setAttribute('data-category', cat);
    button.innerHTML = `<i class="${iconClass}"></i> ${cat}`;
    
    button.addEventListener('click', () => {
      currentCategory = cat;
      updateTabActiveState();
      filterDiscounts();
    });
    
    categoryTabsContainer.appendChild(button);
  });

  // Ensure "All Deals" click binding is reset since it is innerHTML replaced
  categoryTabsContainer.querySelector('[data-category="all"]').addEventListener('click', () => {
    currentCategory = 'all';
    updateTabActiveState();
    filterDiscounts();
  });
}

function updateTabActiveState() {
  const tabs = categoryTabsContainer.querySelectorAll('.tab-item');
  tabs.forEach(tab => {
    if (tab.getAttribute('data-category') === currentCategory) {
      tab.classList.add('active');
    } else {
      tab.classList.remove('active');
    }
  });
}

// Apply text filtering and category filtering in real-time
function filterDiscounts() {
  const searchQuery = resultsSearchInput.value.trim().toLowerCase();
  
  filteredDiscounts = allDiscounts.filter(item => {
    const matchesCategory = currentCategory === 'all' || item.category === currentCategory;
    const matchesSearch = !searchQuery || 
                          item.name.toLowerCase().includes(searchQuery) ||
                          item.description.toLowerCase().includes(searchQuery) ||
                          item.category.toLowerCase().includes(searchQuery);
    return matchesCategory && matchesSearch;
  });

  renderCards();
}

function renderCards() {
  productsGrid.innerHTML = '';

  if (filteredDiscounts.length === 0) {
    productsGrid.classList.add('hidden');
    noResultsView.classList.remove('hidden');
    return;
  }

  productsGrid.classList.remove('hidden');
  noResultsView.classList.add('hidden');

  filteredDiscounts.forEach(item => {
    const card = document.createElement('div');
    card.className = 'product-card';
    
    // Ensure we handle missing links gracefully
    const imgUrl = item.image || 'https://via.placeholder.com/200x200?text=No+Image';
    const productLink = item.link || 'https://www.trinkgut.nl/angebote/';
    const priceDisplay = item.price ? `€ ${item.price}` : 'N/A';
    
    card.innerHTML = `
      <div class="product-img-wrapper">
        <span class="category-tag">${item.category || 'Drink'}</span>
        <img src="${imgUrl}" alt="${item.name}" class="product-img" loading="lazy" onerror="this.src='https://via.placeholder.com/200x200?text=Drink'">
      </div>
      <div class="product-info">
        <h3 class="product-title" title="${item.name}">${item.name}</h3>
        <p class="product-desc" title="${item.description}">${item.description || 'No packaging description available.'}</p>
        <div class="product-pricing-row">
          <div class="price-box">
            <span class="price-label">Offer Price</span>
            <span class="price-value">${priceDisplay}</span>
          </div>
          <a href="${productLink}" target="_blank" class="trinkgut-link" title="Open original offer link">
            <i class="fa-solid fa-arrow-up-right-from-square"></i>
          </a>
        </div>
      </div>
    `;
    
    productsGrid.appendChild(card);
  });
}

/* ==========================================================================
   DYNAMIC FRONTEND DOWNLOAD/EXPORT GENERATORS
   ========================================================================== */
function exportJSON() {
  if (filteredDiscounts.length === 0) return alert('No discounts to export!');
  
  const jsonStr = JSON.stringify(filteredDiscounts, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `trinkgut_discounts_${currentCategory.replace(/\s+/g, '_')}.json`;
  a.click();
  
  URL.revokeObjectURL(url);
}

function exportCSV() {
  if (filteredDiscounts.length === 0) return alert('No discounts to export!');
  
  const headers = ['ID', 'Name', 'Price (€)', 'Category', 'Description', 'Validity Period', 'Product URL', 'Image URL', 'Scraped At'];
  
  const escapeCSV = (val) => {
    if (val === undefined || val === null) return '';
    const str = String(val).replace(/"/g, '""');
    return str.includes(',') || str.includes('\n') || str.includes('"') ? `"${str}"` : str;
  };

  const csvRows = [headers.join(',')];
  
  filteredDiscounts.forEach(item => {
    const row = [
      item.id,
      escapeCSV(item.name),
      escapeCSV(item.price),
      escapeCSV(item.category),
      escapeCSV(item.description),
      escapeCSV(item.validity),
      escapeCSV(item.link),
      escapeCSV(item.image),
      escapeCSV(item.scrapedAt)
    ];
    csvRows.push(row.join(','));
  });

  const csvStr = csvRows.join('\n');
  const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `trinkgut_discounts_${currentCategory.replace(/\s+/g, '_')}.csv`;
  a.click();
  
  URL.revokeObjectURL(url);
}
