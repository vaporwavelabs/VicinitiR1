/* Backup loader for supabase-js: runs while the page is still parsing, so a document.write'd script is loaded and run
   before app.js. Same version and integrity hash as the primary CDN copy. */
if (!window.supabase) document.write('<script src="https://unpkg.com/@supabase/supabase-js@2.45.4/dist/umd/supabase.js" integrity="sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o" crossorigin="anonymous"><\/script>');
