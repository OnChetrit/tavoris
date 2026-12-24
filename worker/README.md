# Optional GPT parsing for Tavoris

GitHub Pages serves the app. By default a small Hebrew classifier and date/time rules run entirely in the browser. No Worker or API account is needed for local imports.

To add the GPT option, deploy this directory separately as a Cloudflare Worker using a Cloudflare account and a funded OpenAI API project. Set a project budget alert and rate limits. The access code is for this single-user tool. Do not distribute it publicly.

1. Run `cd worker` and `npx wrangler login` in your own terminal. Run `npx wrangler deploy` to create the Worker. It rejects requests when secrets are absent.
2. Run `npx wrangler secret put OPENAI_API_KEY` and enter your project key at the prompt. Run `npx wrangler secret put IMPORT_CODE` and enter a separate randomly generated URL-safe code of at least 24 characters. Share only that code privately with the intended user.
3. Set `aiEndpoint` in `notes-ui.js` to the deployed HTTPS Worker URL and publish the client. Keep both secrets out of Git and browser code. The allowed origin defaults to `https://onchetrit.github.io`. Set the Worker variable `SITE_ORIGIN` to change it. The optional `OPENAI_MODEL` variable overrides the model.
4. Select GPT in the import dialog and enter the access code. This sends note lines and the local date to the Worker and OpenAI. Neither the code nor the raw notes go into local storage. Closing the dialog clears the code. For a failed request, deselect GPT to parse locally.

GPT accepts up to 90 lines and 12,000 characters per request with 500 characters per line. Use one date per line. Both modes require review, keep one entry per date and leave start and end empty for duration-only entries. Ambiguous rows, future dates and existing dates are not selected by default.

From the repository root, run `node --test` with Node 22+ to test the parser and mocked Worker. Run `npm ci && npm run build` after SCSS changes.
