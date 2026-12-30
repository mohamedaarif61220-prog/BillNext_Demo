# Billnest Demo for Vercel

Keep index.html and the api folder together in the repository root. Import as Other or update the existing project using its connected branch. Use the default static settings with no custom build command or output directory. Keep api/scan.js in the api folder. Never upload .env or secret files.

No Firebase or login is needed. Data stays in local storage per browser and site. Use fictional data. Reset demo clears all demo businesses in that browser on that domain.

Open Create Sales Invoice → Scan bill or Add Stock → Scan stock. Try a sample without uploading works with no credentials and uses fixed examples, not OCR. Review the sample before posting it to your local demo.

Optional live scanning requires two server environment variables set in Vercel for production, followed by a new deployment.

- GEMINI_API_KEY is your private Gemini key.
- DEMO_SCAN_CODE is a separate random 12–128 character printable ASCII passcode without spaces. Give this only to trusted testers. Never enter the Gemini key on the site.
- GEMINI_MODEL is an optional override for a supported Gemini vision model.

When you click Read bill or Read stock, the selected photo is sent through the Vercel function to Gemini. Use only fictional documents. Provider charges may apply. The function allows five authenticated attempts per minute per running instance across both scan types. Instances can restart or scale, so this is not a project-wide quota. Use provider quotas or leave live scanning disabled to avoid charges. Rotate the code if shared publicly.

## Vercel settings

Keep Fluid compute enabled. The scan function has a 180-second runtime limit, including up to 150 seconds for Gemini. It retries one temporary upstream server error and sends no scan to Firebase. Scans use a single Vercel request. Leave the scan dialog open until the review appears. The default model is gemini-3.1-flash-lite. Check any existing GEMINI_MODEL override before deploying. Keep the demo key separate from production. The built-in examples need no variables or scan code.

Demo Stationery has its own logo. Change or remove it in Settings. Reset demo restores the original sample and clears local demo changes.
