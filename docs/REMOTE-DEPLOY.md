# Hosted dashboard + local production bridge

## Architecture

The Vercel/HTTPS deployment contains only static HTML and brand assets.
The hosted page talks directly to the Studio server on the user's own
`http://127.0.0.1:<port>`. That local process remains responsible for
Phosphene, Ollama, FFmpeg, workspace files, queue cancellation and exports.

`127.0.0.1` refers to the computer running the browser. The pairing therefore
works from that Mac's browser, not from a phone or another computer.

## Vercel

1. Import the repository into Vercel.
2. Keep the generated `vercel.json` settings:
   - install: `pnpm install --frozen-lockfile`
   - build: `pnpm run build:web`
   - output: `dist`
3. Deploy and copy the HTTPS domain.
4. Add this to the Mac's local `.env`:

   ```dotenv
   STUDIO_WEB_URL=https://your-project.vercel.app
   ```

5. Run:

   ```sh
   pnpm start
   ```

6. Approve the browser's Local Network permission when asked. Studio opens the
   hosted page with a pairing fragment, removes that fragment and stores the
   pairing in that browser profile.

After the first pairing, the domain reconnects automatically whenever the
local `pnpm start` process is running. If automatic opening is blocked, open
local Studio once and click **Mở Studio web đã deploy**.

## Any other HTTPS host

Run:

```sh
pnpm run build:web
```

Upload `dist/` as a static site. Apply the response headers from `vercel.json`,
especially:

- `Content-Security-Policy`: allow `connect-src` and `media-src` to
  `http://127.0.0.1:*` and `http://localhost:*`.
- `Permissions-Policy`: allow `local-network-access=(self)`.
- `X-Frame-Options: DENY`.
- `Referrer-Policy: no-referrer`.

Do not add a Vercel rewrite that proxies requests to the user's localhost.
A cloud proxy cannot reach the Mac's loopback interface. All API and media
requests must originate in the browser.

## Pairing and rotation

By default Studio creates:

```text
STUDIO_WORKSPACE/.studio-remote-token
```

The file is mode `0600` and contains a 256-bit URL-safe token. To rotate it,
stop Studio, delete that file and start again; old hosted browser pairings will
stop working. Alternatively set `STUDIO_REMOTE_TOKEN` to a 32..512 character
URL-safe value in `.env`.

The pairing fragment is never sent to Vercel because URL fragments stay in the
browser. Remote requests carry the token directly to `127.0.0.1`; Vercel does
not receive Studio JSON, logs, checkpoints or output.

## Security boundaries

- The local bridge binds only to loopback.
- Every remote browser request requires the token, including CORS preflight and
  media range requests.
- Pairing configuration can only be fetched from the local Studio page.
- Remote origins must be HTTPS (loopback HTTP is allowed for development).
- An authenticated pairing has the full Studio workflow, including Generate,
  Pause, Cancel, Resume and permanent deletion.
- Keep the web browser profile, local `.env`, workspace and token file private.
  A person who obtains the token can operate the local Studio server.

## Troubleshooting

- **Hosted page says it is not connected:** run `pnpm start` and keep the
  terminal process alive.
- **Browser denies Local Network:** allow Local Network access for that site,
  then click **Kết nối máy local**.
- **Wrong port:** use the URL from the pairing page; a local custom
  `STUDIO_PORT` is included automatically.
- **Token changed:** open local Studio and use **Mở Studio web đã deploy**
  again, or click **Ngắt pairing này** and reconnect.
- **A remote phone cannot connect:** open the hosted page in a browser on the
  same Mac that runs Studio.
