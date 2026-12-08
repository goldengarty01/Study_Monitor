/* Website version only (island/?webcam=1): runs before the game starts.
   Finds who is logged in on this website (Supabase keeps the login in this browser) and gives that
   account its own save, so two people sharing a computer never mix up their islands.
   Not logged in? Off to the login page. The cloud copy of the save is handled by js/cloud.js. */
(function () {
  if (!new URLSearchParams(location.search).has("webcam")) return;   // the plain game (run_game.bat) is untouched

  function loggedInUser() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!/^sb-.*-auth-token$/.test(k)) continue;
        const v = JSON.parse(localStorage.getItem(k));
        const session = v && (v.currentSession || v);
        if (session && session.user && session.user.id) return session.user.id;
        if (session && session.access_token) return JSON.parse(atob(session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub;
      }
    } catch (e) { /* unreadable: treat as logged out */ }
    return null;
  }

  const id = loggedInUser();
  if (!id) {
    location.replace("/auth");
    return;
  }
  CW.account = { id };
  CW.SAVE_KEY = CW.DEEP ? `deep-web-${id}` : `castaway-web-${id}`;   // the two worlds have separate saves
})();
