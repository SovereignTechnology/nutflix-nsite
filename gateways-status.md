# Gateway status

Written by `verify.sh`; do not edit by hand. "works" = the static checks pass (every path is PIN's bytes,
no redirects, usable Content-Types, a CSP that allows the page); playing is proved separately (README "Proof").

- Checked: 2026-12-01T18:51:17.902Z
- Site: pear `b96f6f41a93829e9d0ab136ad6a5f1e69f7c94ef`, tree `8b9ad3dbafeab548795c2bccc9ceca4af81b633505657ad0453fbc7897a4bd1b`
- Key: `npub1t2uhpqsznqhcn5q2ljl6ckrq7gmnnk92dhg5jdd4dnfkdknudw9q6069jk`
- Manifest on the relays: `9ee91765a236cc04454ac78cc2f423906e0c020c5e16fa12c2e26c0cb5fb80d5` (2026-12-01T16:43:57.000Z), matches PIN; servers: https://nostr.download, https://blossom.ditto.pub, https://blossom.data.haus, https://blossom.yakihonne.com
- Relay list (10002): wss://relay.nsite.lol

| Gateway | Verdict | Problems | wasm Content-Type | CSP |
|---|---|---|---|---|
| sovpro.dev | unreachable | /: fetch failed; /app.js: fetch failed; /index.html: fetch failed; /nfx/player.js: fetch failed; /nfx/wasm/nfx\_wasm\_bg.wasm: fetch failed; /shell.css: fetch failed; /source.json: fetch failed; /ui.css: fetch failed | - | none |
| nsite.lol | works | - | application/wasm | none |
| nosto.re | fails | /: 502; /app.js: 502; /index.html: 502; /nfx/player.js: 502; /nfx/wasm/nfx\_wasm\_bg.wasm: 502; /shell.css: 502; /source.json: 502; /ui.css: 502 | - | none |
| nwb.tf | fails | /: other bytes than PIN\'s; /app.js: other bytes than PIN\'s; /index.html: other bytes than PIN\'s; /nfx/player.js: other bytes than PIN\'s; /source.json: other bytes than PIN\'s; /ui.css: other bytes than PIN\'s | application/octet-stream | none |
| nsite.run | fails | CSP script-src blocks \'wasm-unsafe-eval\'; CSP connect-src blocks blob: | application/wasm | default-src \'self\'; script-src \'self\' \'unsafe-inline\' blob: https:; style-src \'self\' \'unsafe-inline\' https:; worker-src \'self\' blob:; img-src \* data: blob:; media-src \* data: blob:; font-src \* data: https:; connect-src \'self\' wss: https:; frame-src \'self\' blob: https:; object-src \'none\' |
