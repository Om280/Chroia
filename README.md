# CHROIA

**Colour, Composed.** Turn an image, a collection of inspiration or a feeling into a colour system you can use.

| Part | Language | Does |
|---|---|---|
| `engine/` | Rust (PyO3) | Decoding, sampling, clustering, palette composition, harmony, contrast, colour distance, vision simulation |
| `backend/` | Python (FastAPI) | API, mood interpretation, Pinterest OAuth and API, sessions, storage (SQLite, or Postgres when hosted) |
| `frontend/` | TypeScript (React, Vite) | Studio, previews, gradients, inspiration gallery, library |

The interfaces between them are in [docs/CONTRACTS.md](docs/CONTRACTS.md). Interface rules are in [docs/DESIGN.md](docs/DESIGN.md).

## Run it

Needs Node 22+, [uv](https://docs.astral.sh/uv/) and Rust. If `.toolchain/` exists, its project-local Rust is used.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

Open <http://localhost:5173>.

All tests (Rust, Python, TypeScript):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\test.ps1
```

For a single-process build, run `npm --prefix frontend run build` and start only the API: it serves `frontend/dist`.

## Configuration

Copy `.env.example` to `.env`. Everything is optional; CHROIA works fully without any external account.

### Pinterest

Pinterest requires every installation to have its own app, so you need an app id and secret key from them once.

1. Create an app at <https://developers.pinterest.com/apps/> and add the redirect URI `http://localhost:8787/api/pinterest/callback` exactly.
2. Open Inspiration in CHROIA and paste the app id and secret key. CHROIA checks them with Pinterest and takes you to Pinterest to connect your account. No restart is needed.

The keys are encrypted in `backend/data/pinterest-app.sealed` and can be forgotten from the app, which also drops every Pinterest connection made with them. They can be entered only in development, with `CHROIA_PINTEREST_MODE=auto`, and only from the computer that runs CHROIA. Do not expose the development server to a network (`vite --host`): its visitors would look like that computer.

For a deployed installation, set `CHROIA_PINTEREST_CLIENT_ID`, `CHROIA_PINTEREST_CLIENT_SECRET`, `CHROIA_PINTEREST_REDIRECT_URI` and `CHROIA_SECRET_KEY` in the environment and restart the API. Keys in the environment always win over keys entered in the app.

Without keys, development runs in **sample mode**: clearly labelled boards of CC0 artworks from The Met go through the same gallery and the same engine. No Pinterest account is simulated.

What Pinterest itself limits (checked against its documentation on 12 December 2026):

- Apps registered from 14 September 2026 need Pinterest's approval to read boards and Pins of non-business accounts. Until then the API answers 403 and CHROIA says so.
- Trial access allows 1,000 requests per day for the whole app.
- The developer guidelines forbid storing what the API returns. CHROIA keeps only Pin and board IDs plus the colour analysis it computed itself, so history shows the palette of a Pinterest source but not its pictures.
- Revoking a token needs two-factor authentication on the account that owns the app. Disconnecting always deletes the local tokens, even if revoking fails.

### Language model (optional)

Moods are interpreted by a built-in lexicon, with no network. With `ANTHROPIC_API_KEY` set, a switch on the Mood page lets Claude read the sentence instead. It returns the same structured brief, never colours, and any failure falls back to the lexicon.

What CHROIA stores and sends is described in the [privacy policy](https://chroia.vercel.app/privacy.html).

## Put it online

`vercel.json` runs CHROIA on Vercel with a Postgres database, both on free plans. Vercel's free plan is for personal, non-commercial use.

1. Import the repository at <https://vercel.com/new>. Leave the build settings as they are.
2. Add two environment variables for Production:
   - `CHROIA_DATABASE_URL`: the database's pooled connection string.
   - `CHROIA_SECRET_KEY`: a long random text that stays the same. Changing it disconnects everyone's Pinterest.
3. Deploy. CHROIA creates its tables on first start. The other settings follow from the address Vercel gives the project.
4. In the project's Firewall, add a rate limit for paths that start with `/api/`, for example 100 requests a minute per IP address.

For Pinterest, also set `CHROIA_PINTEREST_CLIENT_ID` and `CHROIA_PINTEREST_CLIENT_SECRET`, and register `https://<your address>/api/pinterest/callback` as the redirect URI.

Vercel installs the engine from `engine/wheels`. After changing `engine/`, run `powershell -ExecutionPolicy Bypass -File scripts\wheel.ps1` and commit the new file. To run the backend tests against Postgres, set `CHROIA_TEST_DATABASE_URL` to a throwaway database.

Sessions nobody has used for 180 days are deleted whenever the server starts.

## Notes

- PyO3 is pinned to 0.27: newer versions need `dlltool` with an assembler on the Windows GNU toolchain, which rustup does not ship.
- `shared/color-fixtures.json` is generated by the Rust engine and checked by the TypeScript tests, so both implementations of the colour maths stay equal.
- `scripts/build_samples.py` rebuilds the sample boards and home page pictures.
