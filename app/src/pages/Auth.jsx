/* Sign up, log in, email code, forgot password.
   Sign-up: name, email, password, date of birth (+ a parent's email if under 18) -> an email with a link
   (or a 6-digit code once the email templates are customised) -> account confirmed. Under-18s: their parent
   then gets an email to approve (see Parent.jsx). */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { askParent, db, pageUrl, ready } from "../lib/supabase.js";
import { age, friendly, today } from "../lib/util.js";
import { Layout, Msg, NotConnected, Submit, useAction } from "../components/ui.jsx";

export default function Auth() {
  const [params] = useSearchParams();
  const mode = params.get("mode");
  const navigate = useNavigate();
  const [view, setView] = useState(mode === "newpassword" ? "newpass" : mode === "signup" ? "signup" : "login");
  const [msg, setMsg] = useState(null);
  const [email, setEmail] = useState("");          // whose code we're waiting for
  const [parentEmail, setParentEmail] = useState(""); // under 18: who to ask once the email is confirmed
  const [dob, setDob] = useState("");
  const [run, busy] = useAction();
  const formRef = useRef(null);

  const go = v => { setView(v); setMsg(null); };
  const minor = (() => { const a = age(dob); return a !== null && a < 18; })();

  // Already logged in (and not here to set a new password)? Straight to your page.
  useEffect(() => {
    if (ready && mode !== "newpassword") db.auth.getSession().then(({ data }) => { if (data.session) navigate("/home", { replace: true }); });
  }, [mode, navigate]);
  useEffect(() => { formRef.current?.querySelector("input:not([type=checkbox])")?.focus(); }, [view]);

  const field = e => Object.fromEntries(new FormData(e.target));

  // ---- log in
  const login = e => {
    e.preventDefault();
    const f = field(e), mail = f.email.trim().toLowerCase();
    run(async () => {
      const { error } = await db.auth.signInWithPassword({ email: mail, password: f.password });
      if (!error) return navigate("/home", { replace: true });
      if (/not confirmed/i.test(error.message)) {
        setEmail(mail);
        await db.auth.resend({ type: "signup", email: mail, options: { emailRedirectTo: pageUrl("/home") } });
        setView("verify");
        return setMsg({ text: "Your email isn't confirmed yet. We just sent you a new email.", kind: "info" });
      }
      setMsg({ text: friendly(error) });
    });
  };

  // ---- sign up
  const signup = e => {
    e.preventDefault();
    const f = field(e), mail = f.email.trim().toLowerCase(), name = f.name.trim(), a = age(f.dob);
    const parent = (f.parent || "").trim().toLowerCase();
    if (name.length < 2) return setMsg({ text: "Please enter a name of at least 2 letters." });
    if (a === null || a < 6 || a > 100) return setMsg({ text: "Please enter a valid date of birth." });
    if (a < 18 && (!parent || parent === mail)) return setMsg({ text: "Under 18: please enter a parent's email (different from yours)." });
    if (f.password.length < 8) return setMsg({ text: "Please choose a password of at least 8 characters." });
    run(async () => {
      const { error } = await db.auth.signUp({
        email: mail, password: f.password,
        options: {
          emailRedirectTo: pageUrl("/home"),   // the confirm link opens your page, logged in
          data: { role: "student", display_name: name, birth_date: f.dob, parent_email: a < 18 ? parent : null },
        },
      });
      if (error) return setMsg({ text: friendly(error) });
      setEmail(mail);
      setParentEmail(a < 18 ? parent : "");
      go("verify");
    });
  };

  // ---- the emailed code
  const verify = e => {
    e.preventDefault();
    const { code } = field(e);
    run(async () => {
      const { error } = await db.auth.verifyOtp({ email, token: code.trim(), type: "signup" });
      if (error) return setMsg({ text: friendly(error) });
      if (parentEmail) {
        const { error: problem } = await askParent(parentEmail);
        sessionStorage.setItem("focus-parent-mail", problem ? "failed" : "sent");
        if (!problem) localStorage.setItem(`focus-asked-${parentEmail}`, "1");
      }
      navigate("/home", { replace: true });
    });
  };
  const resend = () => run(async () => {
    const { error } = await db.auth.resend({ type: "signup", email, options: { emailRedirectTo: pageUrl("/home") } });
    setMsg(error ? { text: friendly(error) } : { text: "Sent again. Check your inbox (and spam folder).", kind: "ok" });
  });

  // ---- forgot password
  const forgot = e => {
    e.preventDefault();
    const mail = field(e).email.trim().toLowerCase();
    run(async () => {
      const { error } = await db.auth.resetPasswordForEmail(mail, { redirectTo: pageUrl("/auth?mode=newpassword") });
      if (error) return setMsg({ text: friendly(error) });
      setEmail(mail);
      go("reset");
    });
  };
  const reset = e => {
    e.preventDefault();
    const f = field(e);
    if (f.password.length < 8) return setMsg({ text: "Please choose a password of at least 8 characters." });
    run(async () => {
      const { error } = await db.auth.verifyOtp({ email, token: f.code.trim(), type: "recovery" });
      if (error) return setMsg({ text: friendly(error) });
      const { error: e2 } = await db.auth.updateUser({ password: f.password });
      if (e2) return setMsg({ text: friendly(e2) });
      navigate("/home", { replace: true });
    });
  };
  // Arrived from the password-reset link: Supabase has signed you in from the address bar
  const newPassword = e => {
    e.preventDefault();
    const { password } = field(e);
    if (password.length < 8) return setMsg({ text: "Please choose a password of at least 8 characters." });
    run(async () => {
      const { data } = await db.auth.getSession();
      if (!data.session) return setMsg({ text: "This reset link has expired. Please use 'Forgot password?' again." });
      const { error } = await db.auth.updateUser({ password });
      if (error) return setMsg({ text: friendly(error) });
      navigate("/home", { replace: true });
    });
  };

  const tabs = (
    <div className="tabs">
      <button type="button" className={view === "login" ? "on" : ""} onClick={() => go("login")}>Log in</button>
      <button type="button" className={view === "signup" ? "on" : ""} onClick={() => go("signup")}>Sign up</button>
    </div>
  );

  return (
    <Layout>
      <div className="card" ref={formRef}>
        {!ready && <NotConnected />}

        {view === "login" && (
          <form onSubmit={login} autoComplete="on">
            {tabs}
            <h2>Welcome back</h2>
            <p className="sub">Log in to keep your streak going.</p>
            <Msg msg={msg} />
            <label className="field">Email<input type="email" name="email" required autoComplete="email" /></label>
            <label className="field">Password<input type="password" name="password" required autoComplete="current-password" /></label>
            <Submit busy={busy} disabled={!ready}>Log in</Submit>
            <div className="row"><button className="link" type="button" onClick={() => go("forgot")}>Forgot password?</button></div>
          </form>
        )}

        {view === "signup" && (
          <form onSubmit={signup} autoComplete="on">
            {tabs}
            <h2>Create your account</h2>
            <p className="sub">Free. We'll email you to confirm it's you.</p>
            <Msg msg={msg} />
            <label className="field">Your name<input name="name" required minLength={2} maxLength={24} autoComplete="nickname" /></label>
            <label className="field">Email<input type="email" name="email" required autoComplete="email" /></label>
            <label className="field">Password <small>At least 8 characters</small>
              <input type="password" name="password" required minLength={8} autoComplete="new-password" /></label>
            <label className="field">Date of birth<input type="date" name="dob" required max={today()} value={dob} onChange={e => setDob(e.target.value)} /></label>
            {minor && (
              <div>
                <p className="msg info">You're under 18, so a parent or guardian needs to approve your account. We'll email them after you confirm your email.</p>
                <label className="field">Parent's or guardian's email<input type="email" name="parent" required autoComplete="off" /></label>
              </div>
            )}
            <label className="check"><input type="checkbox" name="agree" required />
              <span>I agree to the <Link to="/privacy" target="_blank">privacy notice</Link>. The webcam is only used on my own computer.</span></label>
            <Submit busy={busy} disabled={!ready}>Sign up</Submit>
          </form>
        )}

        {view === "verify" && (
          <form onSubmit={verify}>
            <h2>Check your email</h2>
            <p className="sub">We sent an email to <b>{email}</b>. <b>Click the link in it</b>, or type the code here if the email shows one.</p>
            <Msg msg={msg} />
            <label className="field">Code<input className="code-input" name="code" required inputMode="numeric" pattern="[0-9]{6,10}" maxLength={10} autoComplete="one-time-code" /></label>
            <Submit busy={busy}>Confirm</Submit>
            <div className="row">
              <button className="link" type="button" onClick={resend} disabled={busy}>Send a new email</button>
              <button className="link" type="button" onClick={() => go("login")}>Back</button>
            </div>
          </form>
        )}

        {view === "forgot" && (
          <form onSubmit={forgot}>
            <h2>Forgot your password?</h2>
            <p className="sub">We'll email you a link to set a new one.</p>
            <Msg msg={msg} />
            <label className="field">Email<input type="email" name="email" required autoComplete="email" /></label>
            <Submit busy={busy} disabled={!ready}>Email me a link</Submit>
            <div className="row"><button className="link" type="button" onClick={() => go("login")}>Back to log in</button></div>
          </form>
        )}

        {view === "reset" && (
          <form onSubmit={reset}>
            <h2>Set a new password</h2>
            <p className="sub">We emailed <b>{email}</b>. <b>Click the link in it</b>, or enter the code from it here with your new password.</p>
            <Msg msg={msg} />
            <label className="field">Code<input className="code-input" name="code" required inputMode="numeric" pattern="[0-9]{6,10}" maxLength={10} autoComplete="one-time-code" /></label>
            <label className="field">New password <small>At least 8 characters</small>
              <input type="password" name="password" required minLength={8} autoComplete="new-password" /></label>
            <Submit busy={busy}>Save new password</Submit>
            <div className="row"><button className="link" type="button" onClick={() => go("forgot")}>Send a new email</button></div>
          </form>
        )}

        {view === "newpass" && (
          <form onSubmit={newPassword}>
            <h2>Choose a new password</h2>
            <Msg msg={msg} />
            <label className="field">New password <small>At least 8 characters</small>
              <input type="password" name="password" required minLength={8} autoComplete="new-password" /></label>
            <Submit busy={busy}>Save new password</Submit>
          </form>
        )}
      </div>
    </Layout>
  );
}
