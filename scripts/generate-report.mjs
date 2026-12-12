import { chromium } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const input = new URL('../docs/project-report.html', import.meta.url);
const output = new URL('../docs/Project-Report-Template.pdf', import.meta.url);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(fileURLToPath(input)).href);
  await page.pdf({
    path: fileURLToPath(output),
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: '<div style="font-family:Arial;font-size:8px;color:#778475;width:100%;text-align:center">Mini Smart Parking Management System · Report template · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    margin: { top: '18mm', bottom: '20mm', left: '18mm', right: '18mm' },
  });
  console.log(`Generated ${fileURLToPath(output)}. Fill in the team and deployment evidence before submitting.`);
} finally { await browser.close(); }
