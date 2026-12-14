# SHL-Tippet

Tippningsapp för SHL. En enda `index.html` + mappen `logos/`, databas i Supabase.

## Publicera med GitHub Pages
1. Skapa ett nytt repo på github.com (t.ex. `tippet`).
2. Ladda upp innehållet i den här mappen (`index.html`, `logos/`, `README.md`) – dra och släpp i webbläsaren räcker.
3. Settings → Pages → Source: *Deploy from a branch* → Branch: `main`, mapp `/ (root)` → Save.
4. Efter någon minut finns sidan på `https://<ditt-användarnamn>.github.io/tippet/`.

## Nystart av databasen (görs en gång)
Kör `supabase-nystart-2026-12.sql` i Supabase → SQL Editor. Den raderar alla deltagare, tips, poäng,
Veckans utmärkelser och gamla matcher, och lägger in schemat 2026/27 (364 matcher, 157 spelade och låsta).

## Uppdatera sidan senare
Ändra `index.html` i GitHub (penna-ikonen → Commit changes). Pages publicerar om automatiskt.
