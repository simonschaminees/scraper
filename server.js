import express from 'express';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Serve static assets from public folder
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// Enable CORS for all origins (crucial for hybrid FTP/Railway deployment)
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// API Endpoint to check if discounts.json exists and load it
app.get('/api/discounts', (req, res) => {
  const jsonPath = path.join(__dirname, 'discounts.json');
  if (fs.existsSync(jsonPath)) {
    try {
      const rawData = fs.readFileSync(jsonPath, 'utf8');
      const discounts = JSON.parse(rawData);
      return res.json({ success: true, discounts });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Failed to read discounts.json', error: error.message });
    }
  } else {
    return res.json({ success: true, discounts: [], message: 'No discounts file found. Run a scrape first.' });
  }
});

// SSE endpoint to scrape and stream logs in real-time
app.get('/api/scrape-stream', (req, res) => {
  const store = req.query.store || '';
  
  // Set SSE Headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (type, data) => {
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  };

  sendEvent('log', { message: `[System] Starting Playwright scraper for store: "${store || 'Default'}"` });

  // Build scraper command args
  const args = ['scraper.js'];
  if (store) {
    args.push('--store', store);
  }
  args.push('--headless', 'true');

  // Spawn scraper.js as a child process
  const scraperProcess = spawn('node', args, {
    cwd: __dirname,
    env: { ...process.env, FORCE_COLOR: '1' }
  });

  // Helper to handle and parse buffered chunk lines
  let stdoutBuffer = '';
  scraperProcess.stdout.on('data', (data) => {
    stdoutBuffer += data.toString();
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop(); // Keep last incomplete line in buffer

    for (const line of lines) {
      if (line.trim()) {
        sendEvent('log', { message: line });
      }
    }
  });

  let stderrBuffer = '';
  scraperProcess.stderr.on('data', (data) => {
    stderrBuffer += data.toString();
    const lines = stderrBuffer.split(/\r?\n/);
    stderrBuffer = lines.pop();

    for (const line of lines) {
      if (line.trim()) {
        sendEvent('log', { message: `⚠️ ${line}` });
      }
    }
  });

  scraperProcess.on('error', (err) => {
    console.error('Failed to start scraper process:', err);
    sendEvent('error', { message: `Failed to start scraper: ${err.message}` });
    res.end();
  });

  scraperProcess.on('close', (code) => {
    // Flush remaining buffer content
    if (stdoutBuffer.trim()) {
      sendEvent('log', { message: stdoutBuffer });
    }
    if (stderrBuffer.trim()) {
      sendEvent('log', { message: `⚠️ ${stderrBuffer}` });
    }

    if (code === 0) {
      sendEvent('log', { message: '🎉 Scraper completed successfully. Reading output...' });
      
      const jsonPath = path.join(__dirname, 'discounts.json');
      // Read final discounts output file
      fs.readFile(jsonPath, 'utf8', (err, rawData) => {
        if (err) {
          sendEvent('error', { message: `Scrape succeeded but discounts.json could not be read: ${err.message}` });
          res.end();
        } else {
          try {
            const discounts = JSON.parse(rawData);
            sendEvent('complete', { 
              message: `Successfully loaded ${discounts.length} discounts.`, 
              discounts 
            });
          } catch (parseError) {
            sendEvent('error', { message: `Failed to parse generated discounts.json: ${parseError.message}` });
          } finally {
            res.end();
          }
        }
      });
    } else {
      sendEvent('error', { message: `Scraper process exited with non-zero code ${code}` });
      res.end();
    }
  });

  // If the client disconnects (e.g., closes page or clicks stop), terminate the scraper
  req.on('close', () => {
    if (scraperProcess && scraperProcess.exitCode === null) {
      console.log('Client closed SSE connection. Terminating scraper process...');
      scraperProcess.kill('SIGINT');
    }
  });
});

app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(` Trinkgut Scraper Web Interface Started!`);
  console.log(` Local URL: http://localhost:${PORT}`);
  console.log(`==================================================`);
});
