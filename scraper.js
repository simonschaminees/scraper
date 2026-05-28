import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Resolve directory name in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper for parsing command line arguments
function parseArgs() {
  const args = process.argv.slice(2);
  const config = {
    store: null,
    output: 'discounts',
    format: 'both', // json, csv, both
    headless: true,
    limit: null,
    help: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--store' || arg === '-s') {
      config.store = args[++i];
    } else if (arg === '--output' || arg === '-o') {
      config.output = args[++i];
    } else if (arg === '--format' || arg === '-f') {
      config.format = args[++i].toLowerCase();
    } else if (arg === '--headless') {
      const val = args[++i];
      config.headless = val === 'true' || val === '1';
    } else if (arg === '--no-headless') {
      config.headless = false;
    } else if (arg === '--limit' || arg === '-l') {
      config.limit = parseInt(args[++i], 10);
    } else if (arg === '--help' || arg === '-h') {
      config.help = true;
    }
  }

  return config;
}

// Print help menu
function printHelp() {
  console.log(`
=== Trinkgut.nl Discount Scraper ===

Description:
  Scrapes active beverage promotions and discounts from Trinkgut.nl.
  Supports choosing a regional store by postal code/city and exports to JSON & CSV.

Usage:
  node scraper.js [options]

Options:
  -s, --store <query>      Postal code or city of the Trinkgut store (e.g. "48529", "Kleve")
  -o, --output <filename>  Base name for output files without extension (default: "discounts")
  -f, --format <format>    Export format: "json", "csv", or "both" (default: "both")
  -l, --limit <number>     Limit the maximum number of items to scrape
  --no-headless            Run browser in visible mode (default is headless)
  -h, --help               Show this help menu

Examples:
  node scraper.js
  node scraper.js --store "48529"
  node scraper.js -s "Kleve" -f csv -o kleve_deals
  `);
}

// Main execution function
async function main() {
  const config = parseArgs();

  if (config.help) {
    printHelp();
    return;
  }

  console.log('--------------------------------------------------');
  console.log('Starting Trinkgut.nl Discount Scraper...');
  console.log(`- Store Filter:  ${config.store ? `"${config.store}"` : 'Default / None'}`);
  console.log(`- Export Format: ${config.format.toUpperCase()}`);
  console.log(`- Headless Mode: ${config.headless}`);
  console.log(`- Limit Items:   ${config.limit ? config.limit : 'None'}`);
  console.log('--------------------------------------------------');

  const browser = await chromium.launch({
    headless: config.headless,
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36'
  });

  const page = await context.newPage();

  try {
    console.log('Navigating to Trinkgut offers page...');
    await page.goto('https://www.trinkgut.nl/angebote/', { waitUntil: 'load', timeout: 60000 });
    console.log('Waiting for Shopware JS and page to fully settle...');
    await page.waitForTimeout(3000);

    // Handle cookie consent dynamically if it appears
    console.log('Checking for cookie consent banner...');
    const cookieButton = page.locator('#cookiemanager-consent-accept-all, button:has-text("Aanvaard alle cookies"), button:has-text("Alles accepteren"), button:has-text("Accept all"), button.js-cookie-accept-all').first();
    try {
      await cookieButton.waitFor({ state: 'visible', timeout: 4000 });
      console.log('Cookie consent banner detected. Accepting...');
      await cookieButton.click({ force: true });
      console.log('Accepted cookie consent banner.');
      await page.waitForTimeout(1000);
    } catch (e) {
      console.log('No cookie consent banner detected or timed out (continuing).');
    }

    // Handle store selection if store filter is provided
    if (config.store) {
      console.log(`Selecting store with query: "${config.store}"...`);
      
      const searchInput = page.locator('#offcanvas-marketsearch-input');
      let isSearchVisible = await searchInput.isVisible();
      
      if (!isSearchVisible) {
        // Find visible market search buttons first
        const marketSearchBtn = page.locator('button[data-offcanvas-marketsearch="true"], .js-market-search-button, .js-mobile-marketsearch-button').filter({ visible: true }).first();
        
        if (await marketSearchBtn.isVisible()) {
          console.log('Opening store search panel (clicking visible button)...');
          await marketSearchBtn.click();
          await page.waitForTimeout(1000);
        } else {
          console.log('No visible market search button found. Trying fallback first-matched...');
          const fallbackBtn = page.locator('button[data-offcanvas-marketsearch="true"], .js-market-search-button').first();
          if (await fallbackBtn.isVisible()) {
            await fallbackBtn.click({ force: true }).catch(() => {});
            await page.waitForTimeout(1000);
          } else {
            console.log('⚠️ Market search button was not found.');
          }
        }
      } else {
        console.log('Store search panel is already open.');
      }
      
      // Wait for input to be visible and focus
      await searchInput.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      await searchInput.fill(config.store);
      await searchInput.press('Enter');
      console.log('Submitted search query. Waiting for results...');
      
      // Wait for AJAX results list to update
      const resultsList = page.locator('ul[data-offcanvas-market-list="true"]');
      const firstResult = resultsList.locator('li button, li a, li [role="button"]').first();
      
      // Wait up to 5s for the first result to appear in the list
      await firstResult.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {
        console.log('Waiting for search results list to populate...');
      });
      
      if (await firstResult.isVisible()) {
        console.log('Clicking the first matching store result...');
        // Force click to avoid any backdrop interception on the list item itself
        await firstResult.click({ force: true });
        
        console.log('Waiting for the page to reload with regional discounts...');
        try {
          await page.waitForLoadState('networkidle', { timeout: 15000 });
        } catch (e) {
          console.log('Timeout waiting for network idle after store selection. Continuing...');
        }
      } else {
        console.log('⚠️ No store results found for your query. Scraping default/national discounts instead.');
        // Click close button of the off-canvas panel to be clean
        const closeBtn = page.locator('.js-offcanvas-close, .marketsearch-panel-offcanvas-close').first();
        if (await closeBtn.isVisible()) {
          await closeBtn.click({ force: true }).catch(() => {});
        }
      }
    }

    // Scroll page to trigger lazy loading of image elements
    console.log('Scrolling page to ensure all dynamic elements are loaded...');
    await page.evaluate(async () => {
      await new Promise((resolve) => {
        let totalHeight = 0;
        const distance = 100;
        const timer = setInterval(() => {
          const scrollHeight = document.body.scrollHeight;
          window.scrollBy(0, distance);
          totalHeight += distance;

          if (totalHeight >= scrollHeight || totalHeight > 10000) {
            clearInterval(timer);
            resolve();
          }
        }, 50);
      });
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1000);

    console.log('Extracting discount items...');

    // Extract Validity Dates
    const validityText = await page.locator('.cms-block-promotions .intro, .intro').first().evaluate(el => el.textContent.trim()).catch(() => 'Validity info not found');
    console.log(`Promotions validity: ${validityText.replace(/\s+/g, ' ')}`);

    // Parse products under their respective categories
    const products = await page.evaluate((maxLimit) => {
      const items = [];
      const listingWrapper = document.querySelector('.js-listing-wrapper');
      if (!listingWrapper) return [];

      let currentCategory = 'Other';
      const children = Array.from(listingWrapper.children);

      for (const child of children) {
        if (maxLimit && items.length >= maxLimit) {
          break;
        }

        // Check if child is a category header
        if (child.classList.contains('listing-divider') || child.id?.startsWith('product-category-')) {
          const heading = child.querySelector('h4, h3, h2');
          if (heading) {
            currentCategory = heading.textContent.trim();
          }
          continue;
        }

        // Check if child contains product boxes
        const productBox = child.querySelector('.product-box');
        if (productBox) {
          // Extract Name
          const nameEl = productBox.querySelector('.product-name');
          const name = nameEl ? nameEl.textContent.trim() : 'Unknown';

          // Extract Price
          const priceEl = productBox.querySelector('.product-price');
          let price = '';
          if (priceEl) {
            // Reconstruct e.g. "15." + "99" from <sup> tag
            const mainPrice = priceEl.childNodes[0]?.textContent?.trim() || '';
            const fractionEl = priceEl.querySelector('sup');
            const fraction = fractionEl ? fractionEl.textContent.trim() : '';
            price = `${mainPrice}${fraction}`.trim();
          }

          // Extract Description
          const descEl = productBox.querySelector('.product-description');
          const description = descEl ? descEl.textContent.trim().replace(/\s+/g, ' ') : '';

          // Extract Link
          const linkEl = productBox.querySelector('.product-image-link') || productBox.querySelector('a');
          const link = linkEl ? linkEl.href : '';

          // Extract Image
          const imgEl = productBox.querySelector('.product-image-wrapper img, img');
          const image = imgEl ? (imgEl.getAttribute('data-src') || imgEl.src) : '';

          items.push({
            name,
            price,
            category: currentCategory,
            description,
            link,
            image
          });
        }
      }

      return items;
    }, config.limit);

    console.log(`Successfully scraped ${products.length} discount items!`);

    if (products.length === 0) {
      console.log('⚠️ No products were found. The website structure may have changed, or your store filter yielded an empty catalog.');
      return;
    }

    // Process output and add date field
    const processedProducts = products.map((p, idx) => ({
      id: idx + 1,
      name: p.name,
      price: p.price,
      category: p.category,
      description: p.description,
      validity: validityText.replace(/\s+/g, ' '),
      link: p.link,
      image: p.image,
      scrapedAt: new Date().toISOString()
    }));

    // Output formatted console table (limited preview to not spam console)
    console.log('\n--- Scraped Discounts Preview (First 15 items) ---');
    const previewData = processedProducts.slice(0, 15).map(p => ({
      Category: p.category,
      Name: p.name,
      Price: p.price ? `€ ${p.price}` : 'N/A',
      Description: p.description.length > 50 ? p.description.substring(0, 47) + '...' : p.description
    }));
    console.table(previewData);
    if (processedProducts.length > 15) {
      console.log(`... and ${processedProducts.length - 15} more items.`);
    }

    // Export files
    await exportData(processedProducts, config);

  } catch (error) {
    console.error('❌ Error during scraping process:', error);
    try {
      const screenshotPath = path.join(process.cwd(), 'debug_screenshot.png');
      await page.screenshot({ path: screenshotPath });
      console.log(`📸 Saved debug screenshot of current page state to: ${screenshotPath}`);
    } catch (e) {
      console.log('Failed to capture debug screenshot.');
    }
  } finally {
    await browser.close();
    console.log('Browser closed. Scraper run complete.');
  }
}

// Custom export implementation to support JSON and CSV
async function exportData(data, config) {
  const format = config.format;
  const baseName = config.output;

  if (format === 'json' || format === 'both') {
    const jsonPath = path.join(process.cwd(), `${baseName}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2), 'utf8');
    console.log(`✅ Exported JSON output to: ${jsonPath}`);
  }

  if (format === 'csv' || format === 'both') {
    const csvPath = path.join(process.cwd(), `${baseName}.csv`);
    
    // Create CSV header
    const headers = ['ID', 'Name', 'Price (€)', 'Category', 'Description', 'Validity Period', 'Product URL', 'Image URL', 'Scraped At'];
    
    // Format helper to escape quotes and handle commas
    const escapeCSV = (val) => {
      if (val === undefined || val === null) return '';
      const str = String(val).replace(/"/g, '""');
      return str.includes(',') || str.includes('\n') || str.includes('"') ? `"${str}"` : str;
    };

    const csvRows = [headers.join(',')];
    
    for (const item of data) {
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
    }

    fs.writeFileSync(csvPath, csvRows.join('\n'), 'utf8');
    console.log(`✅ Exported CSV output to: ${csvPath}`);
  }
}

// Execute
main();
