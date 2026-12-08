/* Parent approval. The parent arrives from the email link (already signed in) or signs in here with an
   emailed code. They then see the accounts that named their email, and approve or decline each one.
   The decision, with the parent's stated date of birth, is recorded in the database (consent_log). */
import { useCallback, useEffect, useState } from "react";
import { db, pageUrl, ready } from "../lib/supabase.js";
import { age, friendly, today } from "../lib/util.js";
import { Layout, Msg, NotConnected, Submit, useAction } from "../components/ui.jsx";
import { PRICE, buyPremium, cancelPremium, longDate } from "../lib/billing.js";

const LABEL = { pending: "Waiting for you", approved: "✅ Approved", declined: "Declined" };

export default function Parent() {
  const [part, setPart] = useState("loading");   // loading | who | code | requests
  const [email, setEmail] = useState("");
  const [children, setChildren] = useState([]);
  const [msg, setMsg] = useState(null);
  const [run, busy] = useAction();

  const list = useCallback(async note => {
    setPart("requests");
    setMsg(note ? { text: note, kind: "ok" } : null);
    const { data: { user } } = await db.auth.getUser();
    const { data, error } = await db.rpc("pending_children");
    if (error) return setMsg({ text: friendly(error) });
    setChildren(data);
    if (!data.length) {
      // A student's own browser? They must log out so the parent can sign in here.
      const { data: me } = await db.from("profiles").select("role").eq("id", user.id).single();
      setMsg({
        kind: "info",
        text: me && me.role === "student"
          ? `You're logged in as a student (${user.email}). Log out, then your parent signs in here with their own email.`
          : `There are no requests for ${user ? user.email : "this email"}. If the student used a different email for you, ask them to sign up again with this one.`,
      });
    }
  }, []);

  // Coming from the email link, Supabase signs the parent in from the address bar automatically
  useEffect(() => {
    if (ready) db.auth.getSession().then(({ data }) => (data.session ? list() : setPart("who")));
  }, [list]);

  const sendCode = e => {
    e.preventDefault();
    const mail = new FormData(e.target).get("email").trim().toLowerCase();
    run(async () => {
      const { error } = await db.auth.signInWithOtp({
        email: mail, options: { shouldCreateUser: true, emailRedirectTo: pageUrl("/parent"), data: { role: "parent" } },
      });
      if (error) return setMsg({ text: friendly(error) });
      setEmail(mail);
      setMsg(null);
      setPart("code");
    });
  };
  const checkCode = e => {
    e.preventDefault();
    const code = new FormData(e.target).get("code").trim();
    run(async () => {
      const { error } = await db.auth.verifyOtp({ email, token: code, type: "email" });
      if (error) return setMsg({ text: friendly(error) });
      list();
    });
  };
  const logout = async () => { await db.auth.signOut(); setChildren([]); setMsg(null); setPart("who"); };

  return (
    <Layout wide right={part === "requests" && <button className="btn ghost" onClick={logout}>Log out</button>}>
      <div className="card">
        {!ready && <NotConnected />}
        <h1>Parent approval</h1>
        <p className="sub">A student under 18 needs a parent's or guardian's OK before using FOCUS.</p>

        {part === "who" && (
          <form onSubmit={sendCode}>
            <Msg msg={msg} />
            <label className="field">Your email (the one the student entered)<input type="email" name="email" required autoComplete="email" /></label>
            <Submit busy={busy}>Email me a code</Submit>
          </form>
        )}

        {part === "code" && (
          <form onSubmit={checkCode}>
            <Msg msg={msg} />
            <p>We sent an email to <b>{email}</b>. Click the link in it, or enter its code here.</p>
            <label className="field">Code<input className="code-input" name="code" required inputMode="numeric" pattern="[0-9]{6,10}" maxLength={10} autoComplete="one-time-code" /></label>
            <Submit busy={busy}>Continue</Submit>
          </form>
        )}

        {part === "requests" && (
          <>
            <Msg msg={msg} />
            <div className="msg info">
              <b>What FOCUS does:</b> it uses the webcam on the student's own computer to notice distractions while they
              study (phone, eyes closed, leaving the desk) and turns focused study time into progress in a game.
              Video is processed on their computer and never uploaded. We store their name, email, date of birth and
              study progress. You can ask us to delete the account at any time.
            </div>
            {children.map(child => (
              <Child key={child.id} child={child} onError={text => setMsg({ text })} onDone={note => list(note)} />
            ))}
            <ChildrenPremium />
          </>
        )}
      </div>
    </Layout>
  );
}

function Child({ child, onError, onDone }) {
  const [open, setOpen] = useState(child.consent_status === "pending");   // decided: tucked away, but can change
  const [dob, setDob] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [run, busy] = useAction();

  const decide = approve => {
    const a = age(dob);
    if (a === null) return onError("Please enter your date of birth.");
    if (a < 18) return onError("Only an adult (18 or older) can give consent.");
    if (approve && !confirmed) return onError("Please tick the box to confirm you're the parent or guardian.");
    run(async () => {
      const { error } = await db.rpc("decide_child", { child: child.id, approve, parent_birth_date: dob });
      if (error) return onError(friendly(error));
      onDone(approve ? `Approved. ${child.display_name || "The student"} can start using FOCUS now.` : "Declined. The account stays locked.");
    });
  };

  return (
    <div className="child">
      <b>{child.display_name || "A student"}</b> <span className="badge">{LABEL[child.consent_status] || child.consent_status}</span>
      {!open && <> <button className="link" onClick={() => setOpen(true)}>Change my decision</button></>}
      {open && (
        <div>
          <label className="field" style={{ marginTop: 10 }}>Your date of birth <small>Only an adult (18+) can give consent</small>
            <input type="date" max={today()} value={dob} onChange={e => setDob(e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
            <span>I am this student's parent or legal guardian, and I have read what FOCUS does.</span></label>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => decide(true)}>Approve</button>
            <button className="btn red" disabled={busy} onClick={() => decide(false)}>Decline</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Premium for your children: a parent pays (a minor can't agree to a monthly payment). */
function ChildrenPremium() {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = useCallback(() => {
    db.rpc("children_plans").then(({ data, error }) => setRows(error ? null : data || []));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!rows || rows.length === 0) return null;

  const buy = async child => {
    setBusy(child.child_id);
    setMsg(null);
    try {
      const done = await buyPremium({ forChild: child.child_id, description: `Premium for ${child.name} · ₹${PRICE} per month` });
      if (done) { setMsg({ text: `Done! ${child.name} can dive into The Deep now.`, kind: "ok" }); load(); }
    } catch (e) { setMsg({ text: e.message }); }
    setBusy(null);
  };
  const cancel = async child => {
    if (!window.confirm(`Stop ${child.name}'s premium? It stays on until ${longDate(child.premium_until)} and won't be charged again.`)) return;
    setBusy(child.child_id);
    try { await cancelPremium(child.child_id); setMsg({ text: "Cancelled. No more charges.", kind: "ok" }); load(); } catch (e) { setMsg({ text: e.message }); }
    setBusy(null);
  };

  return (
    <div style={{ marginTop: 22 }}>
      <h2>Premium: The Deep</h2>
      <p className="sub">An extra world for your child: 40 dives to real places under the sea, each creature with a true
        fact. ₹{PRICE} per month with UPI Autopay or card, through Razorpay. Cancel any time here. No prizes, no in-game purchases.</p>
      <Msg msg={msg} />
      {rows.map(c => (
        <div key={c.child_id} className="child">
          <b>{c.name}</b>
          <div className="row">
            {c.is_premium
              ? <span>Premium until {longDate(c.premium_until)}{c.cancel_at_end ? " (won't renew)" : ""}</span>
              : <span>Free plan</span>}
            {c.is_premium
              ? (!c.cancel_at_end && ["active", "authenticated", "pending"].includes(c.sub_status) &&
                <button className="btn ghost" disabled={busy === c.child_id} onClick={() => cancel(c)}>Cancel premium</button>)
              : <button className="btn" disabled={busy === c.child_id} onClick={() => buy(c)}>{busy === c.child_id ? "Opening payment…" : `Get Premium · ₹${PRICE}/month`}</button>}
          </div>
        </div>
      ))}
    </div>
  );
}
