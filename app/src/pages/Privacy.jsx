import { Layout } from "../components/ui.jsx";

export default function Privacy() {
  return (
    <Layout wide>
      <div className="card">
        <p className="msg warn">Draft for review by a lawyer before public launch.</p>
        <h1>Privacy notice</h1>
        <p className="sub">In plain words: what FOCUS collects, why, and your rights.</p>

        <h3>What we store</h3>
        <ul>
          <li>Your name, email address and date of birth.</li>
          <li>For students under 18: your parent's or guardian's email, and their decision (with the date of birth they
            gave, to show an adult gave consent).</li>
          <li>Your study progress: focused minutes, streaks, game progress, weekly board results.</li>
        </ul>

        <h3>What we never store</h3>
        <ul>
          <li><b>Webcam video or pictures.</b> The webcam is checked inside your browser, on your own computer. Frames are
            never uploaded or saved.</li>
          <li><b>Screenshots of your screen.</b> If you share your screen, it's judged on your computer and never uploaded.</li>
        </ul>

        <h3>Why</h3>
        <p>To run your account, count your focused study time, keep your streak and board position, and (for premium)
          handle your subscription.</p>

        <h3>Under 18</h3>
        <p>Under India's Digital Personal Data Protection Act, 2023, a parent or guardian must approve a child's account
          before it can be used. Until then the account stays locked.</p>

        <h3>Your rights</h3>
        <p>You (or your parent) can ask to see, correct or delete your data at any time, and withdraw consent.
          Contact: <i>[contact email to be added]</i>.</p>

        <h3>Where data is kept</h3>
        <p>Accounts are stored with our database provider, Supabase.</p>
      </div>
    </Layout>
  );
}
