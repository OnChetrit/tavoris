# Tavoris note import

GitHub Pages hosts the client. By default the Hebrew classifier and date/time rules run locally. With GPT selected, the client sends only the note lines and local date to the configured HTTPS endpoint. The private import code goes in the authorization header. Closing the dialog clears that code. Do not put it in the URL, source, logs or local storage.

## Hosted service

The deployed Cloudflare Worker on ChatGPT Sites uses the handler in `parse.mjs`. Keep its Worker entry point in sync when changing the handler. The site takes a single secret, `SEALED_OPENAI_KEY`. The browser never receives that value or the OpenAI credential. A random 256-bit import code unlocks the sealed credential only on the server. Anyone with the code can incur API usage through the importer. Share it privately, set budget alerts, and rotate it if it leaks.

To rotate the code, run `node --env-file=.env.local worker/seal.mjs /private/path/Tavoris-Access.txt` from the repository root with a new path outside the checkout. Pass its stdout directly to the hosting secret manager as `SEALED_OPENAI_KEY`, then redeploy. Never publish the generated file or the sealed value. Keep the access file apart from the server secret. If both are exposed, revoke the OpenAI key.

For a separate Worker deployment, configure the site origin in `SITE_ORIGIN`, defaulting to `https://onchetrit.github.io`. Set the client endpoint in `notes-ui.js` to its HTTPS URL ending in /parse. Leave the endpoint empty for local-only builds. The default model is gpt-5.4-mini. GPT accepts up to 90 lines, 12,000 characters total and 500 characters per line. Use one date per line. Both modes require review, keep one report per date and leave start and end empty for duration-only entries.

Run `node --test` with Node 22+ for the parser and Worker tests. Run `npm ci && npm run build` after SCSS changes.
