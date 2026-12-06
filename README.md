# nutflix-nsite

Publishes the Nutflix web client as an **nsite** ([NIP-5A](https://github.com/nostr-protocol/nips/blob/master/5A.md)),
so that anyone's nsite infrastructure can serve it, not only ours:

- **public Blossom servers** hold the 7 files (addressed by sha256);
- **public relays** carry the signed manifest (kind 15128: path → sha256) and the key's lists;
- **any nsite gateway** can serve it at `https://<npub>.<gateway>/` (where it runs today:
  [`gateways-status.md`](gateways-status.md)).

There is no app code here. The page is pear's web client (`SovereignTechnology/nutflix-pear`,
`packages/app-web`): the exact tree `https://web.nutflix.xyz/` serves, pinned in [`PIN`](PIN). Peers don't
depend on where the page is hosted: rooms come from the network, video, rendition and relays, and relays,
STUN and WebRTC work from any HTTPS origin. Saved settings start fresh on a new origin.

## Files

| File | What |
|---|---|
| `PIN` | the site: pear commit, tree hash, every file's sha256 and size, the site tar's sha256. Same values as sovtech/alpha `kata/nfxweb/site/pear/PEAR.pin` |
| `publisher.npub` | the dedicated publisher key's npub, one line ([The key](#the-key)) |
| `servers.txt` | Blossom servers, most trusted first |
| `relays.txt` | relays; `lists` marks an indexer that gets only the key's lists |
| `gateways.txt` | gateways `verify.sh` checks |
| `gateways-status.md` | `verify.sh`'s last answer per gateway (written by it; commit it) |
| `publish.sh` → `src/publish.mjs` | the publish flow |
| `verify.sh` → `src/verify.mjs` | the gateway and relay checks |
| `proof/` | the real-browser playback and startup-timing test, run in a Kata VM |
| `test/` | `node --test`, run in a Kata VM (`kata-run`), never on a laptop |

## The key

One root site per key, so the site gets a **dedicated key**. Never the SovTech operator key: its root site
is reserved for SovTech's own nsite.

1. Cameron mints it in Bunker46 (the web UI is reachable from laptop2). The nsec stays in Bunker46; it
   never reaches this repo, a laptop or alpha.
2. Its npub goes in `publisher.npub` (one line; an nsec there is refused).
3. One NIP-46 connection, saved once and reused (`--signer`): in Bunker46 generate a bunker URI that may
   `sign_event` **only kinds 15128, 10063, 10002 and 24242**. That is all `publish.sh` ever asks for
   (`src/events.mjs`). Save it with `nostr-signer connect nutflix-nsite <publisher npub>`. It can sign
   those kinds until it is revoked in Bunker46. Without `--signer`, `publish.sh` asks for a fresh link
   instead: delete that connection after the run, its client key is gone with the process.

## Getting the site tar

`publish.sh` reads the site from the ustar tar that sovtech/alpha's `build-pear.sh` brings back from its
Kata build (the same build that feeds web.nutflix.xyz). It builds in a networked agentrun VM; nothing
builds on the laptop:

```sh
cd ~/Projects/sovtech-alpha        # main, or any branch whose kata/nfxweb/site/pear is main's
bash kata/nfxweb/site/pear/build-pear.sh build ~/.cache/nutflix-nsite-site
# -> ~/.cache/nutflix-nsite-site/build-<stamp>/nutflix-web-site-<pear12>.ustar.tar
#    and "== our tar = PEAR.pin's", "== tree hash = PEAR.pin's", "== every file's sha256 and size = PEAR.pin's"
```

`publish.sh` refuses any tar whose sha256 is not `PIN`'s `tar` line, then checks every file and the tree
hash again. Nothing is extracted to disk.

## Publishing

```sh
npm ci --ignore-scripts
./publish.sh --site-tar <tar> --dry-run   # offline: checks the tar, shows the plan and the first events
./publish.sh --site-tar <tar> --signer nutflix-nsite   # the saved connection
./publish.sh --site-tar <tar>             # or a fresh one, in a terminal: its URI is read with echo off
```

What the real run does, each step a stop if it fails (detail: `src/publish.mjs`'s header):

1. The signer must sign for `publisher.npub`'s key, or nothing is asked of it.
2. A summary; you type `publish`. Nothing is signed before this.
3. One upload token (kind 24242, BUD-11) per blob, scoped to that blob's hash and the servers' domains,
   valid 20 minutes, never written to disk. Every signed event is checked: exactly its template, the
   publisher's key, a valid signature (rebuilt from JSON first, so a cached "verified" flag on the
   returned object counts for nothing).
4. Every blob to every server (BUD-02 `PUT /upload`). Always a PUT, even when the server has the blob: a
   blob only another key owns goes when that key deletes it. Each blob is fetched back and hashed;
   redirects are followed only to public `https` names carrying the same hash. A server counts only
   if it holds all 7.
5. The manifest (kind 15128: `path` tags, the NIP-5A aggregate `x`, `server` tags naming only the servers
   from step 4, title, description, source) and the key's server list (kind 10063), checked again and by
   `nak verify` when nak is on PATH, then sent: the manifest to every relay not marked `lists`, the server
   list to every relay.
6. The key's relay list (kind 10002) naming the relays that accepted the manifest (where gateways look for
   it), sent to every relay, the `lists` indexers included.

The manifest, the two lists and a `record.json` (per-server and per-relay results, the token ids) go to
`out/<UTC stamp>/` (mode 0700; ignored by git; nothing in it is secret). Relay and server text is cleaned
of control characters before it reaches the terminal, nostr-tools' own console output included. Then
run `verify.sh`.

## Verifying

```sh
./verify.sh                                       # every gateway in gateways.txt + the relays; rewrites gateways-status.md
./verify.sh --gateway 'https://{npub}.example.org/'   # one gateway, ad hoc
```

Per gateway, with redirects **not** followed, every path must give exactly `PIN`'s bytes. The checks:

- **Redirects.** The page fetches its wasm with `redirect: 'error'` and preloads `nfx/player.js` with SRI,
  so a gateway answering with a 302 to a Blossom URL breaks it.
- **Content types.** The page must be `text/html`, the scripts a JavaScript type (module scripts are strict)
  and the stylesheets `text/css`.
- **CSP.** The gateway's Content-Security-Policy must allow what pear's own allows: `'wasm-unsafe-eval'`,
  `blob:` media and connections, `wss:`/`https:` connections.
- **The wasm's content type is only recorded.** pear's page wraps the SRI-checked bytes in its own
  `application/wasm` Blob, so a gateway's type for it doesn't matter.

"works" means those static checks pass. The checker asks like a browser, but a gateway can still serve a
browser something else; the [proof](#proof) settles that. Only a run for `publisher.npub` over every listed
gateway rewrites `gateways-status.md`; gateway text is escaped there so it stays literal. Commit it after a run.

## Proof

`proof/playback-vm.sh` plays the real video in headless Chromium, in a throwaway Kata VM, and times each
stage of the startup:

```sh
kata-run --where agentrun --net --no-setup --timeout 3300 --max-wait 5400 -- \
  bash proof/playback-vm.sh https://<npub>.nsite.lol/ https://<npub>.nwb.tf/ https://web.nutflix.xyz/
```

Each URL gets three kinds of run: Play pressed at once (`cold`), Play pressed after the seeder's beacon has
arrived (`settled`), and the same in a browser whose WebRTC cannot use UDP (`nortc`).

**Last run, 2026-12-01, on this pin (pear `b96f6f4`): 14 of 14 played past 8 s** on nsite.lol and
web.nutflix.xyz, with no page error and no CSP violation. nwb.tf still served the previous site (the
manifest was not on relay.primal.net yet), so it was left out. A `verify.sh` check at 2026-12-02
00:23Z found it serving this pin; it has not been played there. Click to first frame:

| Run | Click to first frame |
|---|---|
| `cold` | 37.7-61.1 s, of which 34.8-57.9 s is waiting for a beacon |
| `settled` | 3.7-5.3 s |
| `nortc` | 2.5-3.1 s |

The 2026-11-22 run (pear `008b2f3`, 21 of 21) had `cold` 44.7-55.3 s, `settled` 3.4-5.1 s.

- **The slow start is the wait for a seeder's beacon** (the page's "Finding seeders…"). Beacons are
  ephemeral and republished every 60 s, so the wait is anywhere from 0 to 60 s. The harness's runs follow
  each other and fall into step with the beacon, which is why its `cold` waits all land near 45 s. A
  seeder on nfx 0.1.4 beacons every 30 s, which should shorten it; alpha's still ran nfx 0.1.3 on
  2026-12-01.
- **WebRTC carries video from the start.** In the 10 runs with it on, 2 KB to 1.7 MB had arrived over it
  by the first frame and 5.2 to 28.0 MB by the time playback passed 8 s. Blocking it (`nortc`) did not delay the
  first frame, which then comes over HTTPS.
- **Not covered here:** how many segments came from which source; alpha's predeploy proof counted them.
- **Nor:** alpha's stricter check that the selected pair names its mesh endpoint and that no
  tracker websocket opens (`kata/nfxweb/proof/run-prove-live.sh`, which assumes web.nutflix.xyz's headers).

### The alpha-off drill

The plan "Nutflix keeps working when alpha is unreachable" (2026-11-26) uses this drill as its acceptance
gate. Once it passes, it runs before every PIN and publish here:

```sh
kata-run --where agentrun --net --no-setup --timeout 3300 --max-wait 5400 -- \
  bash proof/playback-vm.sh --alpha-off https://<npub>.nsite.lol/ https://<npub>.nwb.tf/
```

alpha is cut off, and each run checks this before it opens the site: neither `https://web.nutflix.xyz/` nor alpha's
address may answer a 10 s probe, and the WebRTC filter must remove alpha's entries and leave the controls alone. The
probe shows that the page cannot reach alpha, which is what the drill needs. It does not show that the cut is why: an
alpha that is really down, or an address that hangs anyway, reads the same. The guest has no firewall rights, so the
cut is made in the browser (`playback.mjs`, "How alpha is cut"):
- alpha's names (`*.nutflix.xyz`; the apex is not alpha) resolve to an unroutable address, so connections hang
  as they did in the outage. A second pass makes them not resolve at all.
- requests to alpha's address are held, then failed.
- no peer connection sees alpha's STUN servers, or an ICE candidate that carries alpha's IPv4 address as text, in a
  description whose lines end in CRLF or in LF alone. A candidate given as a name (a hostname, an mDNS name) is not
  filtered, and the self-test does not cover it.

A run passes when the Network feed shows a card for each of the two published videos (`WANTED` in `playback.mjs`;
a card shows no address, so each is opened and identified by the one its route names), one of them (`VIDEO`, the one
without the `-4k60` suffix) plays 8 s with bytes over WebRTC, and no HTTP request to alpha got an answer (`alphaFree`;
a websocket to alpha that opens is not counted). The 4K video must be listed; whether it plays is not part of the drill.
Each `RUN` line records the parts separately (`listOk`, `playOk`, `alphaFree`).

**Last runs, 2026-12-02, on pin pear `b96f6f4`, home runner, nsite.lol, two runs per pass (agent-run job 24209):
the listing passes and beacons arrive; playback fails, as expected.** In all four runs neither alpha's name nor its
address answered the probe, the WebRTC filter's literal-IPv4 self-test passed, and no HTTP request to alpha got an
answer.
- **Listing:** both videos, each card opened by its address: 8.5 and 8.1 s after navigation when alpha's names hang,
  3.0 and 2.5 s when they do not resolve (two runs each, so the gap is an indication, not a measurement).
- **Beacons:** 13 to 16 beacon frames per run, and one seeder found 4.6 to 10.4 s after navigation. On `1e0fef5` none
  arrived: pear #157 reads beacons from the read relays too, where booty announces since 2026-11-26.
- **Playback:** failed in all four at about 68 to 73 s, with "no origin served a hash list that verifies". Start-up
  files (hash list, playlists, inits) come only from alpha's HTTPS origin until they come over WebRTC (W2 in the
  WebRTC-first plan). The one peer connection created at page load never finished gathering.
- **nwb.tf, same pin and runner (agent-run job 24348, which ran both hosts again):** the same result. Listing: both
  videos, 9.7 and 9.2 s after navigation when alpha's names hang, 3.5 and 3.5 s when they do not resolve (two runs each).
  Beacons: 10 to 16 beacon frames per run, and one seeder found 5.0 to 11.3 s after navigation. Playback failed in all
  four with "no origin served a hash list that verifies"; the cut was proven in each run, and no HTTP request to alpha
  got an answer. The same job's second pass on nsite.lol agrees (listing 8.5 and 8.3 s hanging, 2.5 and 2.5 s unresolvable;
  playback failed in all four).
- **Not covered:** a punch from outside the home NAT. `kata-run --net` runs on the home runner only.

**Earlier runs.** 2026-11-30, pin pear `1e0fef5`, nsite.lol, four runs: the listing passed (8.8 and 8.3 s with alpha's
names hanging, 2.9 and 3.7 s with them unresolvable), no beacon frame arrived, and playback failed. Pear `1e0fef5` read
beacons from its scoped relays only (`#beaconRelays()`). Earlier runs that day, with a listing check that only
counted cards, took up to 19.6 s when the names hang. 2026-11-27, 8 runs on nsite.lol and nwb.tf, then 2 on
nsite.lol with the stricter listing check: listing passed and playback failed in all 10, and neither alpha's name nor
its address answered the probe. The WebRTC filter was not tested in them (it removed 0 servers and 0 candidates), and
their times include up to 20 s of probing the cut.

## Updating

A new pear release moves alpha's `PEAR.pin` first (the pear session's `m5.sh site`). Then:

1. copy its value lines into `PIN` (keep this file's header);
2. build the tar, then run `publish.sh` and `verify.sh`.

Old blobs stay on the Blossom servers; the manifest is replaced (kind 15128 is replaceable).

## Our own gateway (sovpro.dev on alpha)

`*.sovpro.dev`, `relay.sovpro.dev` and `blossom.sovpro.dev` are listed, but alpha's nsite pod is stopped until
its memory re-budget. Serving the site there also takes the publisher key on alpha's allowlist (publish-only
first, then routed: sovtech/alpha `kata/nsite/README.md` "Allowlist"), and nsedge adding pear's headers on
that host. These are alpha MRs, and they go live on Cameron's go. Until then those entries fail, and each
run reports them.

## Tests

```sh
kata-run --where agentrun --net --no-setup -- bash -c 'npm ci --ignore-scripts && npm test'
```

The tests use fake Blossom servers, fake gateways and throwaway keys, all in-process. The real network is
never touched.

## License

AGPL-3.0-or-later, as nutflix-pear.
