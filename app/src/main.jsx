import { Component, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import "./styles/site.css";
import "./styles/island.css";
import "./styles/premium.css";

/** If a page crashes, show what happened (instead of a blank page) and a way back. */
class Crash extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error("Page crashed:", error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="page">
        <div className="card">
          <h1>Something went wrong</h1>
          <p className="sub">This page hit an error. Reloading usually fixes it. If it keeps happening, send this message to support:</p>
          <p className="msg error"><code>{String(this.state.error && (this.state.error.message || this.state.error))}</code></p>
          <div className="row">
            <button className="btn" onClick={() => location.reload()}>Reload</button>
            <a href="/">Go to the start page</a>
          </div>
        </div>
      </main>
    );
  }
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Crash>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Crash>
  </StrictMode>,
);
