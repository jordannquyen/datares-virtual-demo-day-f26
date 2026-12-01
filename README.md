# Virtual Demo Day

Static site + one Netlify Function (storage via Netlify Blobs). No database.

## Run locally
```
npm install
npx netlify-cli dev
```
Open http://localhost:8888 (needs Node 18+). Local submissions are stored in a local sandbox and don't touch your live site.

## Deploy
Push to GitHub and import the repo in Netlify (no build command needed; netlify.toml handles it),
or run `npx netlify-cli deploy --prod` from this folder.

## Project deletion
Set `PROJECT_DELETE_PASSWORD` in the Netlify site environment variables to enable password-protected deletion.
For local development, set it in your local environment; do not commit the password.

## Removing a project
Netlify dashboard -> your site -> Blobs -> delete the matching project entry from `projects` and `presentations`.

## Customize
- PPTX uploads are optional and limited to 5 MB; uploaded decks get a first-slide card preview.
- Categories: `CATEGORIES` array in index.html
- Colors: CSS variables at the top of index.html
